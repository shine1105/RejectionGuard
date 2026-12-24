import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { compileNext } from './compiler-worker';
import { reviewHandler } from './review-http';
import { WatcherStore } from './store';
import type { CandidateBatch } from '@rejectionguard/rule-compiler/compile';

const time = '2028-01-01T00:00:00.000Z';
const configuration = {
  provider: 'fixture',
  model: 'synthetic',
  endpoint: 'local',
};
const signal = new AbortController().signal;
const quote = 'Synthetic minimum age of 18.';
const candidate: CandidateBatch['candidates'][number] = {
  type: 'age',
  page: 1,
  postCode: null,
  quote,
  fieldsJson: '{"minAge":18,"cutoffDate":"2028-01-01"}',
};

function ingest(
  store: WatcherStore,
  name: string,
  classification: 'notice' | 'corrigendum' | 'calendar' = 'notice',
) {
  return store.ingest(
    {
      title: 'Synthetic ' + name + ' <script>unsafe</script>',
      authority: 'IBPS',
      sourceUrl: 'https://www.ibps.in/' + name + '.pdf',
      examKey: 'synthetic-2028',
      publicationDate: '2028-01-01',
      classification,
    },
    new TextEncoder().encode('%PDF-' + name),
    [
      {
        page: 1,
        text: quote + '\n<script>unsafe</script>',
        method: 'text',
        sections: [],
      },
    ],
    [],
    time,
  ).id;
}

function snapshot(store: WatcherStore, jobId: number, baseVersion = 0) {
  const job = store.compilation.get(jobId)!;
  return {
    documentId: job.documentId,
    baseVersion,
    posts: [],
    rules: job.draft!.rules.map((rule) => ({
      ...rule,
      reviewStatus: 'approved' as const,
    })),
  };
}

test('durable queue deduplicates clients, fences expired workers, backs off and permits operator retry', () => {
  const directory = mkdtempSync(join(tmpdir(), 'rg-queue-'));
  const path = join(directory, 'watcher.sqlite');
  try {
    const old = new WatcherStore(path);
    const notice = ingest(old, 'base');
    ingest(old, 'calendar', 'calendar');
    old.close();
    const raw = new Database(path);
    raw.exec(
      'DROP TABLE compilation_publications; DROP TABLE compilation_approvals; DROP TABLE compilation_jobs; PRAGMA user_version=2;',
    );
    raw.close();

    const first = new WatcherStore(path);
    const second = new WatcherStore(path);
    try {
      expect(second.show(notice)?.id).toBe(notice);
      expect(first.compilation.enqueue('config', '{}', 0)).toBe(1);
      expect(second.compilation.enqueue('config', '{}', 0)).toBe(0);
      const stale = first.compilation.claim('config', 0, 100)!;
      expect(second.compilation.claim('config', 99, 100)).toBeUndefined();
      const current = second.compilation.claim('config', 100, 100)!;
      expect(current.id).toBe(stale.id);
      expect(
        first.compilation.complete(
          stale,
          { rules: [], rejected: [], conflicts: [] },
          101,
        ),
      ).toBe(false);
      expect(second.compilation.renew(current, 150, 100)).toBe(true);
      expect(second.compilation.fail(current, 'fixture failed', 151)).toBe(
        true,
      );
      expect(first.compilation.claim('config', 60_150, 100)).toBeUndefined();
      const last = first.compilation.claim('config', 60_151, 100)!;
      expect(second.compilation.claim('config', 60_251, 100)).toBeUndefined();
      expect(first.compilation.get(last.id)?.state).toBe('failed');
      expect(first.compilation.retry(last.id, 60_251)).toBe(true);
      expect(second.compilation.claim('config', 60_251, 100)?.id).toBe(last.id);
      expect(first.compilation.enqueue('different-config', '{}', 0)).toBe(1);
    } finally {
      first.close();
      second.close();
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('pending drafts require evidence-backed approval and publication rejects a stale amendment', async () => {
  const store = new WatcherStore(':memory:');
  try {
    ingest(store, 'base');
    const baseJob = (await compileNext(
      store,
      configuration,
      async () => [candidate],
      signal,
    ))!;
    const baseSnapshot = snapshot(store, baseJob.id);
    expect(
      store.compilation.get(baseJob.id)?.draft?.rules[0]?.reviewStatus,
    ).toBe('pending');
    expect(store.exams()).toEqual([]);
    const wrongPage = {
      ...baseSnapshot,
      rules: [
        {
          ...baseSnapshot.rules[0],
          evidence: { ...baseSnapshot.rules[0].evidence, page: 2 },
        },
      ],
    };
    expect(
      store.previewCompilation(baseJob.id, wrongPage).blockers.join(' '),
    ).toContain('quotation');
    expect(() =>
      store.approveCompilation(baseJob.id, wrongPage, 'Reviewer', time),
    ).toThrow('quotation');
    expect(() => store.publishCompilation(baseJob.id, 99)).toThrow('approval');
    const approval = store.approveCompilation(
      baseJob.id,
      baseSnapshot,
      'Synthetic reviewer',
      time,
    );
    expect(
      store.approveCompilation(
        baseJob.id,
        baseSnapshot,
        'Other reviewer',
        time,
      ),
    ).toBe(approval);
    expect(store.compilationReview(baseJob.id)?.approvals[0]?.reviewer).toBe(
      'Synthetic reviewer',
    );
    expect(store.exams()).toEqual([]);
    expect(store.publishCompilation(baseJob.id, approval).version).toBe(1);
    expect(store.publishCompilation(baseJob.id, approval).version).toBe(1);

    ingest(store, 'first-amendment', 'corrigendum');
    ingest(store, 'second-amendment', 'corrigendum');
    const one = (await compileNext(
      store,
      configuration,
      async () => [candidate],
      signal,
    ))!;
    const two = (await compileNext(
      store,
      configuration,
      async () => [candidate],
      signal,
    ))!;
    expect(one.id).not.toBe(two.id);
    const firstApproval = store.approveCompilation(
      one.id,
      snapshot(store, one.id, 1),
      'Reviewer',
      time,
    );
    const staleApproval = store.approveCompilation(
      two.id,
      snapshot(store, two.id, 1),
      'Reviewer',
      time,
    );
    expect(store.publishCompilation(one.id, firstApproval).version).toBe(2);
    expect(() => store.publishCompilation(two.id, staleApproval)).toThrow(
      'base version has changed',
    );
    expect(store.exams()[0]?.notification.version).toBe(2);
  } finally {
    store.close();
  }
});

test('local review requires authentication, same-origin mutations, exact preview and explicit publish', async () => {
  const store = new WatcherStore(':memory:');
  try {
    ingest(store, 'base');
    const { id } = (await compileNext(
      store,
      configuration,
      async () => [candidate],
      signal,
    ))!;
    const origin = 'http://127.0.0.1:4174';
    const host = '127.0.0.1:4174';
    const auth = 'Basic ' + btoa('reviewer:synthetic-password');
    const handler = reviewHandler(store, origin, 'synthetic-password');
    const jobPath = '/jobs/' + id;
    const call = (
      path: string,
      values?: Record<string, string>,
      requestOrigin = origin,
    ) =>
      handler(
        new Request(origin + path, {
          method: values ? 'POST' : 'GET',
          headers: { host, authorization: auth, origin: requestOrigin },
          body: values ? new URLSearchParams(values) : undefined,
        }),
      );
    expect(
      (await handler(new Request(origin, { headers: { host } }))).status,
    ).toBe(401);
    expect(
      (
        await handler(
          new Request(origin, {
            headers: { host: 'external.test', authorization: auth },
          }),
        )
      ).status,
    ).toBe(403);
    const page = await call(jobPath);
    expect(await page.text()).toContain('&lt;script&gt;unsafe&lt;/script&gt;');
    const raw = snapshot(store, id);
    const payload = JSON.stringify(store.previewCompilation(id, raw).snapshot);
    expect(
      (
        await call(
          jobPath + '/preview',
          { snapshot: payload },
          'http://external.test',
        )
      ).status,
    ).toBe(403);
    expect(
      (await call(jobPath + '/preview', { snapshot: payload })).status,
    ).toBe(400);
    const pending = {
      ...raw,
      rules: raw.rules.map((rule) => ({
        ...rule,
        reviewStatus: 'pending' as const,
      })),
    };
    store.saveCompilationPreview(id, pending, 0);
    expect(await (await call(jobPath)).text()).toContain('name="decision-0"');
    const form = { mode: 'decisions', revision: '1' };
    const decisions = { ...form, 'decision-0': 'approved' };
    for (const invalid of [
      form,
      { ...decisions, revision: '0' },
      { ...decisions, 'decision-0': 'unknown' },
      { ...decisions, snapshot: payload },
    ]) {
      expect((await call(jobPath + '/preview', invalid)).status).toBe(400);
    }
    expect(store.compilationReview(id)?.savedSnapshot).toEqual(pending);
    const preview = await call(jobPath + '/preview', decisions);
    expect(
      (await call(jobPath + '/preview', { snapshot: payload, revision: '0' }))
        .status,
    ).toBe(400);
    expect(store.compilationReview(id)?.savedSnapshot).toEqual(raw);
    expect(store.compilationReview(id)?.approvals).toHaveLength(0);
    const proof =
      /name="proof" value="([a-f0-9]+)"/u.exec(await preview.text())?.[1] ?? '';
    expect(proof).toHaveLength(64);
    expect(
      (
        await call(jobPath + '/approve', {
          revision: '2',
          snapshot: payload + ' ',
          proof,
          reviewer: 'Reviewer',
          reviewed: 'on',
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await call(jobPath + '/approve', {
          revision: '2',
          snapshot: payload,
          proof,
          reviewer: 'Reviewer',
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await call(jobPath + '/approve', {
          revision: '2',
          snapshot: payload,
          proof,
          reviewer: 'Reviewer',
          reviewed: 'on',
        })
      ).status,
    ).toBe(303);
    expect(store.exams()).toEqual([]);
    const approval = String(store.compilationReview(id)?.approvals[0]?.id);
    expect((await call(jobPath + '/publish', { approval })).status).toBe(400);
    expect(
      (await call(jobPath + '/publish', { approval, publish: 'on' })).status,
    ).toBe(303);
    expect(store.exams()).toHaveLength(1);
  } finally {
    store.close();
  }
});

test('ready drafts can be skipped across providers without suppressing new documents', async () => {
  const store = new WatcherStore(':memory:');
  try {
    ingest(store, 'first');
    const first = await compileNext(
      store,
      configuration,
      async () => [candidate],
      signal,
    );
    expect(first?.state).toBe('ready');
    const other = { ...configuration, provider: 'other-fixture' };
    const next = () =>
      compileNext(
        store,
        other,
        async () => [candidate],
        signal,
        Date.now,
        true,
      );
    expect(await next()).toBeUndefined();
    const later = ingest(store, 'later');
    const second = await next();
    expect(store.compilation.get(second!.id)?.documentId).toBe(later);
    expect(store.exams()).toEqual([]);
  } finally {
    store.close();
  }
});

test('approval rejects a stale revision and preserves the most recent draft', async () => {
  const store = new WatcherStore(':memory:');
  try {
    ingest(store, 'revision');
    const { id } = (await compileNext(
      store,
      configuration,
      async () => [candidate],
      signal,
    ))!;
    const raw = snapshot(store, id);
    const first = store.saveCompilationPreview(id, raw, 0);
    const updated = { ...raw, posts: [{ code: 'S', title: 'Synthetic post' }] };
    store.saveCompilationPreview(id, updated, first.revision);
    expect(() =>
      store.approveCompilation(id, raw, 'Reviewer', time, first.revision),
    ).toThrow('changed');
    expect(store.compilationReview(id)?.savedSnapshot).toEqual(updated);
    expect(store.compilationReview(id)?.approvals).toHaveLength(0);
  } finally {
    store.close();
  }
});

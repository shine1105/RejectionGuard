import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Rule } from '@rejectionguard/rule-schema';
import type { WatcherStore } from './store';

const escape = (value: unknown) =>
  String(value).replace(
    /[&<>"']/gu,
    (character) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        character
      ]!,
  );
const json = (value: unknown) => JSON.stringify(value, null, 2);
const html = (title: string, content: string, status = 200) =>
  new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escape(title)}</title><body><main><h1>${escape(title)}</h1>${content}</main></body></html>`,
    {
      status,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Content-Security-Policy':
          "default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'same-origin',
      },
    },
  );

function secureEqual(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

function jobPage(store: WatcherStore, id: number) {
  const review = store.compilationReview(id);
  if (!review)
    return html('Draft not found', '<a href="/">Compilation jobs</a>', 404);
  const { job, document, base, approvals, published, savedSnapshot } = review;
  const url = '/jobs/' + id;
  const draft = job.draft;
  const source = `<p><a href="${escape(document.url)}" target="_blank" rel="noreferrer">Open source PDF</a></p>`;
  const summary = `<p>${escape(job.state)} · Attempts ${job.attempts}</p><p><code>${escape(job.configuration)}</code></p>`;
  const status = job.error ? `<p>${escape(job.error)}</p>` : '';
  const retry =
    job.state === 'failed'
      ? `<form method="post" action="${url}/retry"><button>Retry failed compilation</button></form>`
      : '';
  if (!draft)
    return html(
      document.title,
      `<p><a href="/">Compilation jobs</a></p>${summary}${source}${status}${retry}`,
    );

  const workingRules = savedSnapshot?.rules ?? draft.rules;
  const prior = base?.rules ?? [];
  const sourceIds = new Set(
    [...prior, ...workingRules].map((rule) => rule.evidence.sourceDocumentId),
  );
  const sources = new Map(
    [...sourceIds].map((sourceId) => [
      sourceId,
      sourceId === document.id ? document : store.show(sourceId),
    ]),
  );
  const candidateEvidence = (rules: Rule[], editable = false) =>
    rules
      .map((rule, index) => {
        const evidence = rule.evidence;
        const cited = sources.get(evidence.sourceDocumentId);
        const page = cited?.pages.find((entry) => entry.page === evidence.page);
        const link = cited
          ? '<a href="' +
            escape(cited.url) +
            '#page=' +
            evidence.page +
            '" target="_blank" rel="noreferrer">Open PDF at page ' +
            evidence.page +
            '</a>'
          : '';
        return (
          '<li><strong>' +
          escape(rule.type) +
          '</strong> · ' +
          (rule.verified
            ? 'Quotation verified'
            : 'Quotation needs correction') +
          ' · review status ' +
          escape(rule.reviewStatus) +
          '<pre>' +
          escape(json({ ...rule, evidence: undefined })) +
          '</pre>' +
          (editable
            ? `<label>Decision for ${escape(rule.id)} <select name="decision-${index}">${['pending', 'approved', 'rejected'].map((value) => `<option${rule.reviewStatus === value ? ' selected' : ''}>${value}</option>`).join('')}</select></label>`
            : '') +
          '<blockquote>' +
          escape(evidence.quote) +
          '</blockquote>' +
          link +
          (page
            ? '<details><summary>Extracted page text (up to 20,000 characters)</summary><pre>' +
              escape(page.text.slice(0, 20_000)) +
              '</pre></details>'
            : '') +
          '</li>'
        );
      })
      .join('');
  const input = json(
    draft.review?.snapshot ?? {
      documentId: document.id,
      baseVersion: base?.version ?? 0,
      publicationDate: document.published ?? undefined,
      posts: base?.posts ?? [],
      rules: [...(base?.rules ?? []), ...draft.rules],
    },
  );
  const existing = approvals
    .map(
      ({ id: approval, reviewer, approved_at, snapshot, notification_id }) => `
    <li>Approval ${approval} by ${escape(reviewer)} on ${escape(approved_at)}
      <details><summary>Approved snapshot</summary><pre>${escape(snapshot)}</pre></details>
      ${
        notification_id
          ? `<p>Published as ${escape(notification_id)}</p>`
          : published
            ? ''
            : `
        <form method="post" action="${url}/publish">
          <input type="hidden" name="approval" value="${approval}">
          <label><input type="checkbox" name="publish" required> Publish this approved snapshot to the examination catalog.</label>
          <button>Publish approved snapshot</button>
        </form>`
      }
    </li>`,
    )
    .join('');
  return html(
    document.title,
    `<p><a href="/">Compilation jobs</a></p>${summary}${source}${status}
    <h2>Rules in this draft</h2>${
      savedSnapshot && !published
        ? `<form method="post" action="${url}/preview">
    <input type="hidden" name="revision" value="${draft.review?.revision}">
    <input type="hidden" name="mode" value="decisions">
    <p>Check each rule against its linked page. Leave uncertain rules pending. Use the separate JSON editor for corrections after saving your decisions.</p>
    <ul>${candidateEvidence(workingRules, true)}</ul>
    <button>Save decisions and preview</button></form>`
        : `<ul>${candidateEvidence(workingRules) || '<li>No valid candidates were extracted.</li>'}</ul>`
    }
    ${prior.length ? '<details><summary>Evidence from the current published version</summary><ul>' + candidateEvidence(prior) + '</ul></details>' : ''}
    ${savedSnapshot ? '<details><summary>Original compiler candidates before draft edits</summary><pre>' + escape(json(draft.rules)) + '</pre></details>' : ''}
    <details><summary>Compiler conflicts and rejections</summary><pre>${escape(json({ conflicts: draft.conflicts, rejected: draft.rejected }))}</pre></details>
    <h2>Recorded approvals</h2><ul>${existing || '<li>No approval recorded.</li>'}</ul>
    ${
      published
        ? `<p>Publication already exists · ${escape(published)}</p>`
        : `
      <h2>Prepare the effective snapshot</h2>
      <p>Check each quotation and its meaning in the original. Resolve conflicts, replace superseded rules and retain valid earlier rules. Set reviewStatus to approved only for rules you approve.</p>
      ${draft.review ? `<p>Saved draft · Revision ${draft.review.revision}</p>` : ''}
      <form method="post" action="${url}/preview">
        <input type="hidden" name="revision" value="${draft.review?.revision ?? 0}">
        <label>Effective snapshot JSON<br><textarea name="snapshot" cols="72" rows="22" required>${escape(input)}</textarea></label><br>
        <button>Save draft and preview changes</button>
      </form>`
    }`,
  );
}

export function reviewHandler(
  store: WatcherStore,
  origin: string,
  password: string,
) {
  const expected =
    'Basic ' + Buffer.from('reviewer:' + password).toString('base64');
  const host = new URL(origin).host;
  const seal = (id: number, revision: number, snapshot: string) =>
    createHmac('sha256', password)
      .update(JSON.stringify([id, revision, snapshot]))
      .digest('hex');

  return async (request: Request) => {
    const url = new URL(request.url);
    if (url.host !== host || request.headers.get('host') !== host)
      return html('Invalid review host', '', 403);
    if (request.method !== 'GET' && request.method !== 'POST')
      return html('Method not allowed', '', 405);
    if (!secureEqual(request.headers.get('authorization') ?? '', expected)) {
      const response = html('Operator sign-in required', '', 401);
      response.headers.set(
        'WWW-Authenticate',
        'Basic realm="RejectionGuard local review", charset="UTF-8"',
      );
      return response;
    }
    if (request.method === 'POST' && request.headers.get('origin') !== origin)
      return html('Cross-origin review request rejected', '', 403);

    if (request.method === 'GET' && url.pathname === '/') {
      const jobs = store.compilation
        .list()
        .map(
          (job) =>
            `<li><a href="/jobs/${job.id}">${escape(job.title)}</a> · ${escape(job.state)} · Attempts ${job.attempts}</li>`,
        )
        .join('');
      return html(
        'Public notice review',
        `<ul>${jobs || '<li>No compilation jobs yet.</li>'}</ul>`,
      );
    }
    const route =
      /^\/jobs\/([1-9]\d*)(?:\/(preview|approve|publish|retry))?$/u.exec(
        url.pathname,
      );
    if (!route || !Number.isSafeInteger(Number(route[1])))
      return html('Review page not found', '', 404);
    const id = Number(route[1]);
    const action = route[2];
    if (request.method === 'GET' && !action) return jobPage(store, id);
    if (request.method !== 'POST' || !action)
      return html('Method not allowed', '', 405);

    const back = `/jobs/${id}`;
    try {
      if (
        !request.headers
          .get('content-type')
          ?.startsWith('application/x-www-form-urlencoded')
      )
        return html('Unsupported review form', '', 415);
      const fields = new URLSearchParams(await request.text());
      if (action === 'retry') {
        if (!store.compilation.retry(id, Date.now()))
          throw new Error('Only failed, unpublished jobs can be retried.');
      } else if (action === 'preview' || action === 'approve') {
        let raw = fields.get('snapshot') ?? '';
        if (action === 'preview' && fields.get('mode') === 'decisions') {
          const saved = store.compilationReview(id)?.savedSnapshot;
          if (!saved || fields.has('snapshot'))
            throw new Error('Reopen the saved draft.');
          raw = JSON.stringify({
            ...saved,
            rules: saved.rules.map((rule, index) => {
              const values = fields.getAll('decision-' + index);
              if (
                values.length !== 1 ||
                !['pending', 'approved', 'rejected'].includes(values[0])
              )
                throw new Error('Choose one valid decision per rule.');
              return { ...rule, reviewStatus: values[0] };
            }),
          });
        }
        if (raw.length > 200_000)
          throw new Error('Snapshot exceeds the review form limit.');
        const snapshot: unknown = JSON.parse(raw);
        const revision = Number(fields.get('revision'));
        if (
          !fields.has('revision') ||
          !Number.isSafeInteger(revision) ||
          revision < 0
        )
          throw new Error('Open the draft again to get its current revision.');
        if (action === 'preview') {
          const preview = store.saveCompilationPreview(id, snapshot, revision);
          const saved = `<p role="status">Draft edits saved · Revision ${preview.revision}. Review status changes here are only recorded as an approval when you confirm on the approval form.</p>`;
          if (preview.blockers.length)
            return html(
              'Review effective changes',
              `<p><a href="${back}">Back to draft and source pages</a></p>
              ${saved}
              <h2>Before you can record approval</h2>
              <p>This is a preview of the draft. Review the rules against the official PDF before marking them approved.</p>
              <ul>${preview.blockers.map((blocker) => '<li>' + escape(blocker) + '</li>').join('')}</ul>
              <form method="post" action="${back}/preview">
                <input type="hidden" name="revision" value="${preview.revision}">
                <label>Effective snapshot JSON<br><textarea name="snapshot" cols="72" rows="22" required>${escape(json(preview.snapshot))}</textarea></label><br>
                <button>Save draft and preview changes</button>
              </form>
              <details><summary>Proposed semantic rule changes</summary><pre>${escape(json(preview.changes))}</pre></details>`,
            );
          const encoded = JSON.stringify(preview.snapshot);
          return html(
            'Review effective changes',
            `<p><a href="${back}">Back to draft</a></p>
            ${saved}
            <h2>Semantic rule changes</h2><pre>${escape(json(preview.changes))}</pre>
            <h2>Effective snapshot</h2><pre>${escape(json(preview.snapshot))}</pre>
            <form method="post" action="${back}/approve">
              <input type="hidden" name="snapshot" value="${escape(encoded)}">
              <input type="hidden" name="revision" value="${preview.revision}">
              <input type="hidden" name="proof" value="${seal(id, preview.revision, encoded)}">
              <label>Reviewer name <input name="reviewer" maxlength="100" required></label><br>
              <label><input type="checkbox" name="reviewed" required> I verified the cited pages, rule meanings and applicability in this snapshot.</label><br>
              <button>Record semantic approval</button>
            </form>`,
          );
        }
        if (
          fields.get('reviewed') !== 'on' ||
          !secureEqual(fields.get('proof') ?? '', seal(id, revision, raw))
        )
          throw new Error(
            'Preview this exact snapshot and explicitly confirm semantic review.',
          );
        store.approveCompilation(
          id,
          snapshot,
          fields.get('reviewer') ?? '',
          new Date().toISOString(),
          revision,
        );
      } else {
        const approval = Number(fields.get('approval'));
        if (
          fields.get('publish') !== 'on' ||
          !Number.isSafeInteger(approval) ||
          approval < 1
        )
          throw new Error('Confirm which approved snapshot to publish.');
        store.publishCompilation(id, approval);
      }
      return new Response(null, {
        status: 303,
        headers: { Location: back, 'Cache-Control': 'no-store' },
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Review operation failed.';
      return html(
        'Review operation blocked',
        `<p>${escape(message)}</p><a href="${back}">Return to draft</a>`,
        400,
      );
    }
  };
}

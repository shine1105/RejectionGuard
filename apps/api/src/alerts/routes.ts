import type { Context, Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { endpointSchema, pushSchema, syncSchema } from '@rejectionguard/alerts';
import { defaultStateFile, WatcherStore } from '@rejectionguard/watcher';
import { AlertStore, Conflict, defaultAlertsFile } from './store';
import { vapid } from './delivery';

const routes = '/api/v1/alerts';
const deletePushSchema = z.strictObject({ endpoint: endpointSchema });

function open() {
  return new AlertStore(process.env.ALERTS_DB_PATH || defaultAlertsFile);
}

function setup(context: Context) {
  const key = /^Bearer ([A-Za-z0-9_-]{43})$/u.exec(
    context.req.header('Authorization') ?? '',
  )?.[1];
  if (!key) return;
  const store = open();
  try {
    const state = store.get(key);
    return state ? { key, state } : undefined;
  } finally {
    store.close();
  }
}

async function body(context: Context) {
  if (
    !context.req
      .header('Content-Type')
      ?.toLowerCase()
      .startsWith('application/json')
  )
    return;
  try {
    return (await context.req.json()) as unknown;
  } catch {
    return undefined;
  }
}

function denied(context: Context) {
  return context.json({ error: 'A valid sync key is required.' }, 401);
}

export function registerAlerts(app: Hono) {
  app.use(`${routes}/*`, async (context, next) => {
    context.header('Cache-Control', 'no-store');
    if (process.env.ALERTS_SYNC_ENABLED !== 'true') {
      if (
        context.req.path === `${routes}/config` &&
        context.req.method === 'GET'
      )
        return context.json({ syncEnabled: false, publicKey: null });
      return context.json({ error: 'Alert synchronization is disabled.' }, 403);
    }
    await next();
  });
  app.use(
    `${routes}/*`,
    bodyLimit({
      maxSize: 24_000,
      onError: (context) =>
        context.json({ error: 'The alert request is too large.' }, 413),
    }),
  );
  app.get(`${routes}/config`, (context) =>
    context.json({ syncEnabled: true, publicKey: vapid()?.publicKey ?? null }),
  );
  app.post(`${routes}/account`, async (context) => {
    if (!z.strictObject({}).safeParse(await body(context)).success)
      return context.json({ error: 'Expected a JSON object.' }, 400);
    const store = open();
    try {
      return context.json(store.create(), 201);
    } finally {
      store.close();
    }
  });
  app.delete(`${routes}/account`, (context) => {
    const auth = setup(context);
    if (!auth) return denied(context);
    const store = open();
    try {
      store.delete(auth.key);
      return context.body(null, 204);
    } finally {
      store.close();
    }
  });
  app.get(`${routes}/preferences`, (context) => {
    const auth = setup(context);
    return auth ? context.json(auth.state) : denied(context);
  });
  app.put(`${routes}/preferences`, async (context) => {
    const auth = setup(context);
    if (!auth) return denied(context);
    const state = syncSchema.safeParse(await body(context));
    if (!state.success)
      return context.json({ error: 'Invalid alert preferences.' }, 400);
    const watcher = new WatcherStore(
      process.env.WATCHER_DB_PATH || defaultStateFile,
    );
    const store = open();
    try {
      const version = new Map(
        watcher
          .exams()
          .map(({ examId, notification }) => [examId, notification.version]),
      );
      const updated = store.update(auth.key, state.data, version);
      return updated ? context.json(updated) : denied(context);
    } catch (error) {
      if (error instanceof Conflict)
        return context.json({ error: error.message }, 409);
      throw error;
    } finally {
      store.close();
      watcher.close();
    }
  });
  app.post(`${routes}/subscribe`, async (context) => {
    const auth = setup(context);
    if (!auth) return denied(context);
    if (!vapid())
      return context.json({ error: 'Web Push is not configured.' }, 503);
    const parsed = pushSchema.safeParse(await body(context));
    if (!parsed.success)
      return context.json(
        { error: 'Invalid or unsupported browser push subscription.' },
        400,
      );
    const store = open();
    try {
      store.subscribe(auth.key, parsed.data);
      return context.body(null, 204);
    } catch (error) {
      if (error instanceof Conflict)
        return context.json({ error: error.message }, 409);
      if (!store.get(auth.key)) return denied(context);
      throw error;
    } finally {
      store.close();
    }
  });
  app.delete(`${routes}/subscribe`, async (context) => {
    const auth = setup(context);
    if (!auth) return denied(context);
    const parsed = deletePushSchema.safeParse(await body(context));
    if (!parsed.success)
      return context.json({ error: 'Invalid subscription endpoint.' }, 400);
    const store = open();
    try {
      store.unsubscribe(auth.key, parsed.data.endpoint);
      return context.body(null, 204);
    } finally {
      store.close();
    }
  });
}

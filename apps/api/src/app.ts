import { Hono } from 'hono';
import {
  defaultStateFile,
  readers,
  WatcherStore,
} from '@rejectionguard/watcher';

import { registerAlerts } from './alerts/routes';

export const app = new Hono();
registerAlerts(app);

app.get('/health', (context) => context.json({ status: 'ok' }));

app.get('/api/v1/authorities', (context) =>
  context.json(
    readers.map(({ authority, url }) => ({
      code: authority,
      noticeBoard: url,
    })),
  ),
);

function watch<T>(read: (store: WatcherStore) => T) {
  const store = new WatcherStore(
    process.env.WATCHER_DB_PATH || defaultStateFile,
  );
  try {
    return read(store);
  } finally {
    store.close();
  }
}

app.get('/api/v1/exams', (context) =>
  context.json(watch((store) => store.exams())),
);
app.get('/api/v1/calendar', (context) =>
  context.json(watch((store) => store.calendar())),
);
app.get('/api/v1/exams/:id', (context) => {
  const exam = watch((store) => store.latest(context.req.param('id')));
  return exam
    ? context.json(exam)
    : context.json({ error: 'Examination not found.' }, 404);
});
app.get('/api/v1/exams/:id/posts', (context) => {
  const exam = watch((store) => store.latest(context.req.param('id')));
  return exam
    ? context.json(exam.posts)
    : context.json({ error: 'Examination not found.' }, 404);
});
app.get('/api/v1/exams/:id/rules', (context) => {
  const exam = watch((store) => store.latest(context.req.param('id')));
  return exam
    ? context.json(exam.rules)
    : context.json({ error: 'Examination not found.' }, 404);
});
app.get('/api/v1/exams/:id/changes', (context) => {
  const changes = watch((store) => store.changes(context.req.param('id')));
  return changes.length
    ? context.json(changes)
    : context.json({ error: 'Examination not found.' }, 404);
});

app.get('/api/v1/documents/:id', (context) => {
  const source = watch((store) =>
    store.documentSource(context.req.param('id')),
  );
  return source
    ? context.json(source)
    : context.json({ error: 'Source document not found.' }, 404);
});

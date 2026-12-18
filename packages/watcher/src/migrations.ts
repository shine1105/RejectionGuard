import type { Database } from 'bun:sqlite';

export function migrateSqlite(db: Database, migrations: readonly string[]) {
  const version = db.query<{ user_version: number }, []>('PRAGMA user_version');
  function current() {
    const value = version.get()?.user_version ?? 0;
    if (value > migrations.length)
      throw new Error('Database schema is newer than this release.');
    return value;
  }
  if (current() === migrations.length) return;
  db.transaction(() => {
    for (let index = current(); index < migrations.length; index++) {
      db.exec(migrations[index]);
      db.exec(`PRAGMA user_version = ${index + 1}`);
    }
  }).immediate();
}

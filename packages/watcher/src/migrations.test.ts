import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import { migrateSqlite } from './migrations';

test('adopts unversioned data and runs upgrades once', () => {
  const db = new Database(':memory:');
  try {
    db.exec(
      'CREATE TABLE sample(id INTEGER PRIMARY KEY); INSERT INTO sample VALUES (1);',
    );
    const migrations = [
      'CREATE TABLE IF NOT EXISTS sample(id INTEGER PRIMARY KEY);',
      'ALTER TABLE sample ADD COLUMN label TEXT DEFAULT "kept";',
    ];
    migrateSqlite(db, migrations);
    migrateSqlite(db, migrations);
    expect(db.query('PRAGMA user_version').get()).toEqual({ user_version: 2 });
    expect(db.query('SELECT * FROM sample').all()).toEqual([
      { id: 1, label: 'kept' },
    ]);
  } finally {
    db.close();
  }
});

test('failed upgrades roll back data and schema version together', () => {
  const db = new Database(':memory:');
  try {
    const migrations = ['CREATE TABLE sample(id INTEGER PRIMARY KEY);'];
    migrateSqlite(db, migrations);
    expect(() =>
      migrateSqlite(db, [
        ...migrations,
        'INSERT INTO sample VALUES (1); INVALID SQL;',
      ]),
    ).toThrow();
    expect(db.query('PRAGMA user_version').get()).toEqual({ user_version: 1 });
    expect(db.query('SELECT * FROM sample').all()).toEqual([]);
    expect(() => migrateSqlite(db, [])).toThrow('newer than this release');
  } finally {
    db.close();
  }
});

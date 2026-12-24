import { expect, test } from 'bun:test';
import { checkDatabase } from './client';

const databaseUrl = process.env.DATABASE_URL;

test.skipIf(!databaseUrl)(
  'Drizzle connects to PostgreSQL and executes a query',
  async () => {
    if (!databaseUrl) throw new Error('DATABASE_URL is required');
    expect(await checkDatabase(databaseUrl)).toBe(true);
  },
  15_000,
);

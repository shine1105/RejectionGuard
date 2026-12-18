import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';

export async function checkDatabase(databaseUrl: string) {
  const client = postgres(databaseUrl, { connect_timeout: 5, max: 1 });

  try {
    const [row] = await drizzle(client).execute<{ connected: number }>(
      sql`select 1 as connected`,
    );
    return row?.connected === 1;
  } finally {
    await client.end({ timeout: 5 });
  }
}

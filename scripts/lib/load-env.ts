import * as nextEnv from '@next/env';
import type { DbClient } from '../../src/server/db/client';

const loadEnvConfig =
  nextEnv.loadEnvConfig ??
  (nextEnv as unknown as { default?: { loadEnvConfig?: typeof nextEnv.loadEnvConfig } }).default
    ?.loadEnvConfig;

/**
 * Loads `.env` and `.env.local` using Next.js env rules so standalone CLI
 * scripts behave identically to the Next.js server runtime.
 */
export function loadProjectEnv(): void {
  loadEnvConfig?.(process.cwd(), process.env.NODE_ENV !== 'production');
}

export async function withMigrationDb<T>(
  run: (db: DbClient) => Promise<T>,
  connectionString = (process.env.DATABASE_URL_MIGRATIONS ?? '').trim(),
): Promise<T> {
  if (!connectionString) {
    throw new Error('DATABASE_URL_MIGRATIONS must be set in .env.');
  }

  const { createDbConnection } = await import('../../src/server/db/client');
  const { sql, db } = createDbConnection(connectionString, { max: 1, idleTimeoutSeconds: 10 });
  try {
    return await run(db);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

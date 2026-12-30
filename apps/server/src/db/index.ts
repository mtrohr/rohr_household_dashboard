import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import * as schema from './schema.js';

/** Works from src/db (dev and tests) and from dist (production). */
function migrationsFolder(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  return join(here, here.endsWith('dist') ? '../drizzle' : '../../drizzle');
}

export function openDatabase(dataDir: string) {
  mkdirSync(dataDir, { recursive: true });
  const sqlite = new Database(join(dataDir, 'hub.db'));
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
  sqlite.pragma('busy_timeout = 5000');
  const db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder: migrationsFolder() });
  return { db, sqlite };
}
export type Db = ReturnType<typeof openDatabase>['db'];

export const now = () => new Date().toISOString();
export const stamps = () => {
  const t = now();
  return { createdAt: t, updatedAt: t };
};

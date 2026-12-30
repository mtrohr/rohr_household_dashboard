import { eq } from 'drizzle-orm';
import { seal, unseal } from './auth/crypto.js';
import { type Db, now, stamps } from './db/index.js';
import { secrets } from './db/schema.js';

/** Stored passwords and API keys. Values never go to the browser or the logs. */
export function secretStore(db: Db, key: Buffer) {
  return {
    set(name: string, value: string) {
      const sealed = seal(key, name, value);
      db.insert(secrets)
        .values({ key: name, ...sealed, ...stamps() })
        .onConflictDoUpdate({ target: secrets.key, set: { ...sealed, updatedAt: now() } })
        .run();
    },
    get(name: string): string | undefined {
      const row = db.select().from(secrets).where(eq(secrets.key, name)).get();
      return row ? unseal(key, name, row) : undefined;
    },
    delete(name: string) {
      db.delete(secrets).where(eq(secrets.key, name)).run();
    },
  };
}

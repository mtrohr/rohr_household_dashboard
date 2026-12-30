import { type Settings, settingsSchema } from '@hub/shared';
import { type Db, now, stamps } from './db/index.js';
import { settings } from './db/schema.js';

export function readSettings(db: Db): Settings {
  const rows = db.select().from(settings).all();
  return settingsSchema.parse(Object.fromEntries(rows.map((r) => [r.key, JSON.parse(r.valueJson) as unknown])));
}

export function writeSettings(db: Db, patch: Partial<Settings>) {
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    const valueJson = JSON.stringify(value);
    db.insert(settings)
      .values({ key, valueJson, ...stamps() })
      .onConflictDoUpdate({ target: settings.key, set: { valueJson, updatedAt: now() } })
      .run();
  }
}

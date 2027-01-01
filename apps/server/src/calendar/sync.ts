import { and, eq } from 'drizzle-orm';
import type { Context } from '../context.js';
import { now, stamps } from '../db/index.js';
import { calendarAccounts, calendarObjects, calendars } from '../db/schema.js';
import { secretStore } from '../secrets.js';
import { AuthError, type CaldavClient, icloudClient } from './caldav.js';
import { type GetText, safeGet } from './net.js';
import { rebuildAll, rebuildCalendar } from './store.js';

export interface Integrations {
  caldav(username: string, password: string): CaldavClient;
  get: GetText;
}

export const realIntegrations: Integrations = { caldav: icloudClient, get: safeGet };

type Account = typeof calendarAccounts.$inferSelect;
export const secretName = (accountId: string) => `calendar:${accountId}`;

/** Fetches an ICS link and refuses anything that is not a calendar file. */
async function getIcs(get: GetText, url: string, headers: Record<string, string> = {}) {
  const response = await get(url, headers);
  if (response.status === 304) return null;
  if (response.status !== 200) throw new Error(`The calendar link answered ${response.status}.`);
  if (!/^\s*BEGIN:VCALENDAR/.test(response.body) || !/END:VCALENDAR\s*$/.test(response.body)) {
    throw new Error('That link did not return a complete calendar.');
  }
  return response;
}

export function createCalendarSync(context: Pick<Context, 'db' | 'config' | 'live'>, integrations: Integrations) {
  const { db, config, live } = context;
  const secrets = secretStore(db, config.key);
  let running: Promise<void> | undefined;
  let rebuiltOn = '';

  function saveObject(calendarId: string, href: string, etag: string, ics: string) {
    db.insert(calendarObjects)
      .values({ calendarId, href, etag, ics, ...stamps() })
      .onConflictDoUpdate({
        target: [calendarObjects.calendarId, calendarObjects.href],
        set: { etag, ics, updatedAt: now() },
      })
      .run();
  }

  /** Lists an account's calendars and records new, renamed and removed ones. */
  async function discover(account: Account, client: CaldavClient) {
    const remote = await client.calendars();
    const known = db.select().from(calendars).where(eq(calendars.accountId, account.id)).all();
    db.transaction(() => {
      for (const calendar of remote) {
        const existing = known.find((k) => k.url === calendar.url);
        if (existing) {
          db.update(calendars).set({ name: calendar.name }).where(eq(calendars.id, existing.id)).run();
        } else {
          db.insert(calendars)
            .values({
              id: crypto.randomUUID(),
              accountId: account.id,
              url: calendar.url,
              name: calendar.name,
              ...stamps(),
            })
            .run();
        }
      }
      // An empty list is more likely a fault than an account with every calendar deleted.
      if (!remote.length) return;
      for (const gone of known.filter((k) => !remote.some((r) => r.url === k.url))) {
        db.delete(calendars).where(eq(calendars.id, gone.id)).run();
      }
    });
    return remote;
  }

  async function syncIcloud(account: Account): Promise<boolean> {
    const password = secrets.get(secretName(account.id));
    const client = integrations.caldav(account.username!, password!);
    const remote = await discover(account, client);
    let changed = false;
    for (const calendar of db.select().from(calendars).where(eq(calendars.accountId, account.id)).all()) {
      const ctag = remote.find((r) => r.url === calendar.url)?.ctag ?? null;
      if (!calendar.shown || (ctag !== null && ctag === calendar.ctag)) continue;
      const listing = await client.list(calendar.url);
      const stored = db.select().from(calendarObjects).where(eq(calendarObjects.calendarId, calendar.id)).all();
      const etags = new Map(stored.map((s) => [s.href, s.etag]));
      const wanted = listing.filter((l) => etags.get(l.href) !== l.etag).map((l) => l.href);
      const fetched = await client.fetch(calendar.url, wanted);
      const present = new Set(listing.map((l) => l.href));
      // Every request succeeded, so apply the whole change at once.
      db.transaction(() => {
        for (const object of fetched) saveObject(calendar.id, object.href, object.etag, object.ics);
        for (const old of stored.filter((x) => !present.has(x.href))) {
          db.delete(calendarObjects)
            .where(and(eq(calendarObjects.calendarId, calendar.id), eq(calendarObjects.href, old.href)))
            .run();
        }
        db.update(calendars).set({ ctag, updatedAt: now() }).where(eq(calendars.id, calendar.id)).run();
      });
      rebuildCalendar(db, calendar.id);
      changed = true;
    }
    return changed;
  }

  async function syncIcs(account: Account): Promise<boolean> {
    const calendar = db.select().from(calendars).where(eq(calendars.accountId, account.id)).get();
    if (!calendar?.shown) return false;
    const validators = JSON.parse(calendar.ctag ?? '{}') as { etag?: string; modified?: string };
    const response = await getIcs(integrations.get, secrets.get(secretName(account.id))!, {
      ...(validators.etag ? { 'if-none-match': validators.etag } : {}),
      ...(validators.modified ? { 'if-modified-since': validators.modified } : {}),
    });
    if (!response) return false;
    const stored = db.select().from(calendarObjects).where(eq(calendarObjects.calendarId, calendar.id)).get();
    const ctag = JSON.stringify({ etag: response.headers.etag, modified: response.headers['last-modified'] });
    db.update(calendars).set({ ctag }).where(eq(calendars.id, calendar.id)).run();
    if (stored?.ics === response.body) return false;
    saveObject(calendar.id, 'feed', '', response.body);
    rebuildCalendar(db, calendar.id);
    return true;
  }

  async function syncAccount(account: Account) {
    try {
      const changed = account.kind === 'icloud' ? await syncIcloud(account) : await syncIcs(account);
      db.update(calendarAccounts)
        .set({ status: 'ok', lastOkAt: now(), lastError: null, updatedAt: now() })
        .where(eq(calendarAccounts.id, account.id))
        .run();
      if (changed || account.status !== 'ok') live.publish('calendar');
    } catch (error) {
      const status = error instanceof AuthError ? 'auth_failed' : 'error';
      // Errors from this module carry no address or password.
      const lastError = error instanceof Error ? error.message.slice(0, 200) : 'Unknown error';
      db.update(calendarAccounts)
        .set({ status, lastError, updatedAt: now() })
        .where(eq(calendarAccounts.id, account.id))
        .run();
      if (status !== account.status) live.publish('calendar');
    }
  }

  /** Syncs every account. A call during a run waits for that run. */
  function run(): Promise<void> {
    running ??= (async () => {
      const today = now().slice(0, 10);
      // The window moves with the calendar, so expand again once a day.
      if (rebuiltOn !== today) {
        rebuildAll(db);
        rebuiltOn = today;
      }
      for (const account of db.select().from(calendarAccounts).all()) {
        // A refused password stays refused until a parent enters a new one.
        if (account.status !== 'auth_failed') await syncAccount(account);
      }
    })().finally(() => (running = undefined));
    return running;
  }

  /** Every 5 minutes, give or take 30 seconds. Returns a stop function. */
  function start(): () => void {
    let timer: NodeJS.Timeout;
    const tick = () => {
      void run()
        .catch(() => undefined)
        .finally(() => (timer = setTimeout(tick, 270_000 + Math.random() * 60_000)));
    };
    timer = setTimeout(tick, 2000);
    return () => clearTimeout(timer);
  }

  return { run, start, syncAccount, discover, getIcs: (url: string) => getIcs(integrations.get, url), secrets };
}
export type CalendarSync = ReturnType<typeof createCalendarSync>;

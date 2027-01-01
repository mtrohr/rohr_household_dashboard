import { type CalendarEvent, type CalendarResponse, type HubEventInput, hubEventSchema, zonedToUtc } from '@hub/shared';
import { and, eq, gt, gte, isNull, lt, or } from 'drizzle-orm';
import type { Db } from '../db/index.js';
import { calendarAccounts, calendarObjects, calendars, hubEvents, occurrences } from '../db/schema.js';
import { readSettings } from '../settings.js';
import { buildCalendar, expand, type HubEvent, type Occurrence, type Window } from './expand.js';

/** How far back and ahead occurrences are kept: about 6 months and 18 months. */
export function syncWindow(now = new Date()): Window {
  return { from: new Date(now.getTime() - 183 * 86_400_000), to: new Date(now.getTime() + 548 * 86_400_000) };
}

type Row = Occurrence & { calendarId: string | null; hubEventId: string | null };

function insert(db: Db, rows: Row[]) {
  for (let i = 0; i < rows.length; i += 200)
    db.insert(occurrences)
      .values(rows.slice(i, i + 200))
      .run();
}

export function rebuildCalendar(db: Db, calendarId: string) {
  const home = readSettings(db).timeZone;
  const window = syncWindow();
  const objects = db.select().from(calendarObjects).where(eq(calendarObjects.calendarId, calendarId)).all();
  const rows = objects.flatMap((object) => {
    try {
      return expand(object.ics, window, home).map((o) => ({ ...o, calendarId, hubEventId: null }));
    } catch {
      // One unreadable event must not hide the rest of the calendar.
      return [];
    }
  });
  db.transaction(() => {
    db.delete(occurrences).where(eq(occurrences.calendarId, calendarId)).run();
    insert(db, rows);
  });
}

export const toHubEvent = (row: typeof hubEvents.$inferSelect): HubEvent => ({
  id: row.id,
  input: hubEventSchema.parse({ ...(JSON.parse(row.inputJson) as object), memberId: row.memberId }),
  timeZone: row.timeZone,
  exdates: JSON.parse(row.exdatesJson) as string[],
  sequence: row.sequence,
  updatedAt: row.updatedAt,
});

export const liveHubEvents = (db: Db): HubEvent[] =>
  db.select().from(hubEvents).where(isNull(hubEvents.deletedAt)).all().map(toHubEvent);

export function rebuildHubEvent(db: Db, id: string) {
  const row = db.select().from(hubEvents).where(eq(hubEvents.id, id)).get();
  db.transaction(() => {
    db.delete(occurrences).where(eq(occurrences.hubEventId, id)).run();
    if (!row || row.deletedAt) return;
    const found = expand(buildCalendar([toHubEvent(row)], 'Family Hub'), syncWindow(), row.timeZone);
    insert(
      db,
      found.map((o) => ({ ...o, calendarId: null, hubEventId: id })),
    );
  });
}

export function rebuildAll(db: Db) {
  for (const { id } of db.select({ id: calendars.id }).from(calendars).all()) rebuildCalendar(db, id);
  for (const { id } of db.select({ id: hubEvents.id }).from(hubEvents).all()) rebuildHubEvent(db, id);
}

/** Events on the dates `from` (included) to `to` (excluded) in the household's zone. */
export function readCalendar(db: Db, from: string, to: string): CalendarResponse {
  const zone = readSettings(db).timeZone;
  const fromUtc = new Date(zonedToUtc(`${from}T00:00:00`, zone)).toISOString();
  const toUtc = new Date(zonedToUtc(`${to}T00:00:00`, zone)).toISOString();

  const rows = db
    .select({ o: occurrences, calendar: calendars, hub: hubEvents })
    .from(occurrences)
    .leftJoin(calendars, eq(calendars.id, occurrences.calendarId))
    .leftJoin(hubEvents, eq(hubEvents.id, occurrences.hubEventId))
    .where(
      and(
        or(isNull(calendars.id), eq(calendars.shown, true)),
        or(
          and(
            eq(occurrences.allDay, false),
            lt(occurrences.start, toUtc),
            or(gt(occurrences.end, fromUtc), gte(occurrences.start, fromUtc)),
          ),
          and(eq(occurrences.allDay, true), lt(occurrences.start, to), gt(occurrences.end, from)),
        ),
      ),
    )
    .all();

  const inputs = new Map<string, HubEventInput>();
  const events: CalendarEvent[] = rows.map(({ o, calendar, hub }) => {
    let input: HubEventInput | undefined;
    if (hub) {
      input = inputs.get(hub.id) ?? toHubEvent(hub).input;
      inputs.set(hub.id, input);
    }
    return {
      key: `${o.hubEventId ?? o.calendarId}:${o.uid}:${o.recurrenceId || o.start}`,
      title: o.title,
      start: o.start,
      end: o.end,
      allDay: o.allDay,
      location: o.location,
      notes: o.notes,
      memberId: hub ? hub.memberId : (calendar?.memberId ?? null),
      source: calendar?.name ?? 'Family Hub',
      ...(input
        ? { hub: { id: o.hubEventId!, occurrence: o.recurrenceId, repeats: input.repeat !== 'none', input } }
        : {}),
    };
  });
  events.sort(
    (a, b) => Number(b.allDay) - Number(a.allDay) || a.start.localeCompare(b.start) || a.title.localeCompare(b.title),
  );

  const sources = db
    .selectDistinct({
      id: calendarAccounts.id,
      label: calendarAccounts.label,
      status: calendarAccounts.status,
      lastOkAt: calendarAccounts.lastOkAt,
    })
    .from(calendarAccounts)
    .innerJoin(calendars, eq(calendars.accountId, calendarAccounts.id))
    .where(eq(calendars.shown, true))
    .all();
  return { events, sources };
}

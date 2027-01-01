import { addDays, type HubEventInput, isTimeZone, offsetAt, wallIn, zonedToUtc } from '@hub/shared';
import ICAL from 'ical.js';

/** One occurrence. `start` and `end` are UTC instants, or dates for all-day events (end exclusive). */
export interface Occurrence {
  uid: string;
  /** The occurrence's original wall clock start. Stable across edits of one occurrence. */
  recurrenceId: string;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  location: string;
  notes: string;
}

export interface Window {
  from: Date;
  to: Date;
}

const MAX_STEPS = 50_000;
const pad = (n: number, width = 2) => String(n).padStart(width, '0');
const wallOf = (t: ICAL.Time) =>
  `${pad(t.year, 4)}-${pad(t.month)}-${pad(t.day)}T${pad(t.hour)}:${pad(t.minute)}:${pad(t.second)}`;
const dateOf = (t: ICAL.Time) => wallOf(t).slice(0, 10);

/** A floating ical.js time, so recurrence steps follow the wall clock and not UTC. */
const floating = (wall: string, isDate: boolean) =>
  new ICAL.Time(
    {
      year: Number(wall.slice(0, 4)),
      month: Number(wall.slice(5, 7)),
      day: Number(wall.slice(8, 10)),
      hour: Number(wall.slice(11, 13)),
      minute: Number(wall.slice(14, 16)),
      second: Number(wall.slice(17, 19)),
      isDate,
    },
    ICAL.Timezone.localTimezone,
  );

interface Zone {
  toUtc(wall: string): number;
  toWall(instant: number): string;
}

const iana = (timeZone: string): Zone => ({
  toUtc: (wall) => zonedToUtc(wall, timeZone),
  toWall: (instant) => wallIn(timeZone, instant),
});

const UTC: Zone = { toUtc: (wall) => Date.parse(`${wall}Z`), toWall: (i) => new Date(i).toISOString().slice(0, 19) };

/** A zone defined only by the file, for names like "Central Standard Time". */
function fromVtimezone(component: ICAL.Component): Zone {
  const zone = new ICAL.Timezone(component);
  const toUtc = (wall: string) => {
    const time = floating(wall, false);
    time.zone = zone;
    return time.toUnixTime() * 1000;
  };
  // Only UNTIL needs the reverse direction, and the offset at that moment is enough.
  return { toUtc, toWall: (instant) => UTC.toWall(2 * instant - toUtc(UTC.toWall(instant))) };
}

function zoneFor(property: ICAL.Property, root: ICAL.Component, home: string): Zone {
  const value = property.getFirstValue() as ICAL.Time;
  if (value.zone === ICAL.Timezone.utcTimezone) return UTC;
  const tzid = property.getParameter('tzid') as string | undefined;
  if (!tzid) return iana(home);
  // Some clients prefix the IANA name with a path of their own.
  const name = /[A-Za-z_]+\/[A-Za-z_+-]+(\/[A-Za-z_+-]+)?$/.exec(tzid)?.[0] ?? tzid;
  if (isTimeZone(name)) return iana(name);
  const defined = root.getAllSubcomponents('vtimezone').find((c) => c.getFirstPropertyValue('tzid') === tzid);
  return defined ? fromVtimezone(defined) : iana(home);
}

interface Parsed {
  component: ICAL.Component;
  allDay: boolean;
  zone: Zone;
  startWall: string;
  /** Length in milliseconds, or in days for all-day events. */
  length: number;
}

function read(component: ICAL.Component, root: ICAL.Component, home: string): Parsed | null {
  const startProp = component.getFirstProperty('dtstart');
  if (!startProp) return null;
  const start = startProp.getFirstValue() as ICAL.Time;
  const allDay = start.isDate;
  const zone = allDay ? iana(home) : zoneFor(startProp, root, home);
  const startWall = wallOf(start);

  const endProp = component.getFirstProperty('dtend');
  const duration = component.getFirstPropertyValue('duration') as ICAL.Duration | null;
  let length: number;
  if (endProp) {
    const end = endProp.getFirstValue() as ICAL.Time;
    length = allDay
      ? (Date.parse(dateOf(end)) - Date.parse(dateOf(start))) / 86_400_000
      : zoneFor(endProp, root, home).toUtc(wallOf(end)) - zone.toUtc(startWall);
  } else if (duration) {
    length = allDay ? duration.toSeconds() / 86_400 : duration.toSeconds() * 1000;
  } else length = allDay ? 1 : 0;
  return { component, allDay, zone, startWall, length: Math.max(length, allDay ? 1 : 0) };
}

/** The key two times share when they name the same moment. */
const momentKey = (time: ICAL.Time, property: ICAL.Property, master: Parsed, root: ICAL.Component, home: string) =>
  master.allDay ? dateOf(time) : String(zoneFor(property, root, home).toUtc(wallOf(time)));
const keyOfWall = (wall: string, event: Parsed) => (event.allDay ? wall.slice(0, 10) : String(event.zone.toUtc(wall)));

function occurrence(uid: string, recurrenceId: string, event: Parsed, startWall: string): Occurrence {
  const text = (name: string) => String(event.component.getFirstPropertyValue(name) ?? '').trim();
  const start = event.allDay ? startWall.slice(0, 10) : new Date(event.zone.toUtc(startWall)).toISOString();
  const end = event.allDay
    ? addDays(start, event.length)
    : new Date(event.zone.toUtc(startWall) + event.length).toISOString();
  return {
    uid,
    recurrenceId,
    title: text('summary') || 'Busy',
    start,
    end,
    allDay: event.allDay,
    location: text('location'),
    notes: text('description').slice(0, 2000),
  };
}

const cancelled = (event: Parsed) => event.component.getFirstPropertyValue('status') === 'CANCELLED';

function overlaps(o: Occurrence, window: Window) {
  const from = o.allDay ? window.from.toISOString().slice(0, 10) : window.from.toISOString();
  const to = o.allDay ? window.to.toISOString().slice(0, 10) : window.to.toISOString();
  return o.start < to && (o.end > from || o.start >= from);
}

/** Starts of a repeating event up to the end of the window, as wall clock strings. */
function starts(master: Parsed, window: Window): string[] {
  const found: string[] = [];
  const limit = window.to.getTime();
  for (const property of master.component.getAllProperties('rrule')) {
    const rule = (property.getFirstValue() as ICAL.Recur).clone();
    // UNTIL arrives in UTC. The iterator walks wall clock time, so move it there.
    if (rule.until && !rule.until.isDate && rule.until.zone === ICAL.Timezone.utcTimezone) {
      rule.until = floating(master.zone.toWall(Date.parse(`${wallOf(rule.until)}Z`)), false);
    }
    const iterator = rule.iterator(floating(master.startWall, master.allDay));
    for (let step = 0; step < MAX_STEPS; step++) {
      const next = iterator.next() as ICAL.Time | null;
      if (!next) break;
      const wall = wallOf(next);
      if (Date.parse(`${wall}Z`) - 2 * 86_400_000 > limit) break;
      found.push(wall);
    }
  }
  return found;
}

/** Expands every event in an iCalendar document into the occurrences that touch the window. */
export function expand(ics: string, window: Window, homeZone: string): Occurrence[] {
  const root = new ICAL.Component(ICAL.parse(ics) as unknown as [string, unknown[], unknown[]]);
  const byUid = new Map<string, ICAL.Component[]>();
  for (const event of root.getAllSubcomponents('vevent')) {
    const uid = String(event.getFirstPropertyValue('uid') ?? '');
    byUid.set(uid, [...(byUid.get(uid) ?? []), event]);
  }

  const result: Occurrence[] = [];
  for (const [uid, components] of byUid) {
    const masterComponent = components.find((c) => !c.hasProperty('recurrence-id'));
    const master = masterComponent ? read(masterComponent, root, homeZone) : null;
    const overrides = components
      .filter((c) => c.hasProperty('recurrence-id'))
      .flatMap((component) => {
        const parsed = read(component, root, homeZone);
        if (!parsed) return [];
        const property = component.getFirstProperty('recurrence-id')!;
        const time = property.getFirstValue() as ICAL.Time;
        const key = momentKey(time, property, master ?? parsed, root, homeZone);
        return [{ parsed, key, wall: wallOf(time) }];
      });
    const replaced = new Set(overrides.map((o) => o.key));

    for (const { parsed, wall } of overrides) {
      if (!cancelled(parsed)) result.push(occurrence(uid, wall, parsed, parsed.startWall));
    }
    if (!master || cancelled(master)) continue;

    const excluded = new Set<string>();
    const extra: string[] = [];
    for (const name of ['exdate', 'rdate']) {
      for (const property of master.component.getAllProperties(name)) {
        for (const value of property.getValues() as ICAL.Time[]) {
          if (!(value instanceof ICAL.Time)) continue;
          if (name === 'exdate') excluded.add(momentKey(value, property, master, root, homeZone));
          else extra.push(wallOf(value));
        }
      }
    }
    const repeats = master.component.hasProperty('rrule') || extra.length > 0;
    const walls = repeats ? new Set([master.startWall, ...starts(master, window), ...extra]) : [master.startWall];
    for (const wall of walls) {
      const key = keyOfWall(wall, master);
      if (excluded.has(key) || replaced.has(key)) continue;
      result.push(occurrence(uid, repeats ? wall : '', master, wall));
    }
  }
  return result.filter((o) => overlaps(o, window));
}

/* Writing iCalendar, for Family Hub events and the feed. */

const escapeText = (value: string) =>
  value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** Lines longer than 75 bytes continue on the next line, as RFC 5545 asks. */
function fold(line: string): string {
  let out = '';
  let size = 0;
  for (const char of line) {
    const bytes = Buffer.byteLength(char);
    if (size + bytes > 74) {
      out += '\r\n ';
      size = 1;
    }
    out += char;
    size += bytes;
  }
  return out;
}

const compact = (value: string) => value.replace(/[-:]/g, '');

const offsetText = (minutes: number) =>
  `${minutes < 0 ? '-' : '+'}${pad(Math.floor(Math.abs(minutes) / 60))}${pad(Math.abs(minutes) % 60)}`;

/** A VTIMEZONE listing each clock change between two years, found by asking the runtime. */
export function vtimezone(timeZone: string, firstYear: number, lastYear: number): string[] {
  const lines = ['BEGIN:VTIMEZONE', `TZID:${timeZone}`];
  const part = (kind: 'STANDARD' | 'DAYLIGHT', wall: string, from: number, to: number) =>
    lines.push(
      `BEGIN:${kind}`,
      `DTSTART:${compact(wall)}`,
      `TZOFFSETFROM:${offsetText(from)}`,
      `TZOFFSETTO:${offsetText(to)}`,
      `END:${kind}`,
    );
  const begin = Date.UTC(firstYear, 0, 1);
  let offset = offsetAt(timeZone, begin);
  part('STANDARD', `${firstYear}-01-01T00:00:00`, offset, offset);
  for (let day = begin; day < Date.UTC(lastYear + 1, 0, 1); day += 86_400_000) {
    const next = offsetAt(timeZone, day + 86_400_000);
    if (next === offset) continue;
    let low = day;
    let high = day + 86_400_000;
    while (high - low > 60_000) {
      const middle = Math.floor((low + high) / 120_000) * 60_000;
      if (offsetAt(timeZone, middle) === offset) low = middle;
      else high = middle;
    }
    // The change is written in the wall clock that was running just before it.
    const wall = new Date(high + offset * 60_000).toISOString().slice(0, 19);
    part(next > offset ? 'DAYLIGHT' : 'STANDARD', wall, offset, next);
    offset = next;
  }
  lines.push('END:VTIMEZONE');
  return lines;
}

const RULES: Record<HubEventInput['repeat'], string> = {
  none: '',
  daily: 'FREQ=DAILY',
  weekly: 'FREQ=WEEKLY',
  biweekly: 'FREQ=WEEKLY;INTERVAL=2',
  monthly: 'FREQ=MONTHLY',
  yearly: 'FREQ=YEARLY',
};

export interface HubEvent {
  id: string;
  input: HubEventInput;
  timeZone: string;
  exdates: string[];
  sequence: number;
  updatedAt: string;
}

function vevent({ id, input, timeZone, exdates, sequence, updatedAt }: HubEvent): string[] {
  const time = (name: string, wall: string) =>
    input.allDay ? `${name};VALUE=DATE:${compact(wall.slice(0, 10))}` : `${name};TZID=${timeZone}:${compact(wall)}`;
  const lines = [
    'BEGIN:VEVENT',
    `UID:${id}@family-hub`,
    `DTSTAMP:${compact(updatedAt.slice(0, 19))}Z`,
    `SEQUENCE:${sequence}`,
    `SUMMARY:${escapeText(input.title)}`,
    time('DTSTART', input.allDay ? input.startDate : `${input.startDate}T${input.startTime}:00`),
    time('DTEND', input.allDay ? addDays(input.endDate, 1) : `${input.endDate}T${input.endTime}:00`),
  ];
  if (input.repeat !== 'none') {
    let until = '';
    if (input.until) {
      until = input.allDay
        ? `;UNTIL=${compact(input.until)}`
        : `;UNTIL=${compact(new Date(zonedToUtc(`${input.until}T23:59:59`, timeZone)).toISOString().slice(0, 19))}Z`;
    }
    lines.push(`RRULE:${RULES[input.repeat]}${until}`);
    for (const wall of exdates) lines.push(time('EXDATE', wall));
  }
  if (input.location) lines.push(`LOCATION:${escapeText(input.location)}`);
  if (input.notes) lines.push(`DESCRIPTION:${escapeText(input.notes)}`);
  lines.push('END:VEVENT');
  return lines;
}

export function buildCalendar(events: HubEvent[], name: string): string {
  const zones = [...new Set(events.filter((e) => !e.input.allDay).map((e) => e.timeZone))];
  const year = new Date().getUTCFullYear();
  const firstYear = Math.min(year - 1, ...events.map((e) => Number(e.input.startDate.slice(0, 4))));
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Family Hub//EN',
    'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:${escapeText(name)}`,
    ...zones.flatMap((zone) => vtimezone(zone, firstYear, year + 10)),
    ...events.flatMap(vevent),
    'END:VCALENDAR',
  ];
  return `${lines.map(fold).join('\r\n')}\r\n`;
}

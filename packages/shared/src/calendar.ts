import { z } from 'zod';
import { addDays, dateIn } from './dates';

const date = z.iso.date();
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const text = (max: number) => z.string().trim().max(max);

export const repeatSchema = z.enum(['none', 'daily', 'weekly', 'biweekly', 'monthly', 'yearly']);
export type Repeat = z.infer<typeof repeatSchema>;

/** An event added on the wall or a phone. Times are wall clock in the household's zone. */
export const hubEventSchema = z
  .object({
    title: text(200).min(1),
    memberId: z.uuid().nullable(),
    allDay: z.boolean(),
    startDate: date,
    /** Last day of the event, included. */
    endDate: date,
    startTime: time.optional(),
    endTime: time.optional(),
    repeat: repeatSchema.default('none'),
    until: date.nullable().default(null),
    location: text(200).default(''),
    notes: text(2000).default(''),
  })
  .refine((e) => e.allDay || (e.startTime && e.endTime), 'A timed event needs a start and an end time')
  .refine(
    (e) => (e.allDay ? e.endDate >= e.startDate : `${e.endDate} ${e.endTime}` >= `${e.startDate} ${e.startTime}`),
    'The event ends before it starts',
  )
  .refine((e) => e.until === null || e.until >= e.startDate, 'Repeat ends before the event starts');
export type HubEventInput = z.infer<typeof hubEventSchema>;

export const icloudAccountSchema = z.object({
  kind: z.literal('icloud'),
  username: z.email(),
  password: z.string().trim().min(8).max(100),
});
export const icsAccountSchema = z.object({
  kind: z.literal('ics'),
  label: text(60).min(1),
  url: z
    .string()
    .trim()
    .max(2000)
    .transform((u) => u.replace(/^webcal:\/\//i, 'https://'))
    .pipe(z.url({ protocol: /^https?$/ })),
});
export const calendarAccountSchema = z.discriminatedUnion('kind', [icloudAccountSchema, icsAccountSchema]);
export const calendarPatchSchema = z.object({ shown: z.boolean(), memberId: z.uuid().nullable() }).partial();
export const rangeSchema = z
  .object({ from: date, to: date })
  .refine((r) => r.to > r.from && r.to <= addDays(r.from, 400), 'Ask for 1 to 400 days');

export interface CalendarEvent {
  /** Stable for one occurrence. */
  key: string;
  title: string;
  /** UTC instant, or `YYYY-MM-DD` for all-day events. */
  start: string;
  /** Exclusive. */
  end: string;
  allDay: boolean;
  location: string;
  notes: string;
  /** null means everyone. */
  memberId: string | null;
  /** Calendar name, shown as the source. */
  source: string;
  /** Present on events this app owns. Others are read only. */
  hub?: { id: string; occurrence: string; repeats: boolean; input: HubEventInput };
}

export type SourceStatus = 'ok' | 'error' | 'auth_failed';

export interface CalendarResponse {
  events: CalendarEvent[];
  /** Outside calendars on screen, with how fresh each one is. */
  sources: { id: string; label: string; status: SourceStatus; lastOkAt: string | null }[];
}

export interface CalendarAccount {
  id: string;
  kind: 'icloud' | 'ics';
  label: string;
  status: SourceStatus;
  lastOkAt: string | null;
  lastError: string | null;
  calendars: { id: string; name: string; shown: boolean; memberId: string | null }[];
}

/** The days an event touches, as dates in the household's zone. */
export function daysOf(event: Pick<CalendarEvent, 'start' | 'end' | 'allDay'>, timeZone: string): string[] {
  const first = event.allDay ? event.start : dateIn(timeZone, new Date(event.start));
  // An event ending at midnight does not spill into the next day.
  const last = event.allDay
    ? addDays(event.end, -1)
    : dateIn(timeZone, new Date(Math.max(Date.parse(event.start), Date.parse(event.end) - 1)));
  const days = [first];
  while (days.at(-1)! < last && days.length < 400) days.push(addDays(days.at(-1)!, 1));
  return days;
}

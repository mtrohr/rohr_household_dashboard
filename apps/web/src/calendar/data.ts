import {
  addDays,
  type CalendarEvent,
  type CalendarResponse,
  daysOf,
  formatDate,
  type Member,
  weekOf,
} from '@hub/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '../api';

export type View = 'day' | 'week' | 'month' | 'agenda';

export const AGENDA_DAYS = 30;

/** The dates a view covers, and what one step of its arrows moves to. */
export function period(view: View, date: string) {
  if (view === 'day') return { days: [date], previous: addDays(date, -1), next: addDays(date, 1) };
  if (view === 'week') return { days: weekOf(date), previous: addDays(date, -7), next: addDays(date, 7) };
  if (view === 'agenda') {
    return {
      days: Array.from({ length: AGENDA_DAYS }, (_, i) => addDays(date, i)),
      previous: addDays(date, -AGENDA_DAYS),
      next: addDays(date, AGENDA_DAYS),
    };
  }
  const first = `${date.slice(0, 7)}-01`;
  const start = weekOf(first)[0]!;
  const nextMonth = `${addDays(first, 32).slice(0, 7)}-01`;
  const weeks = Math.ceil((Date.parse(nextMonth) - Date.parse(start)) / (7 * 86_400_000));
  return {
    days: Array.from({ length: weeks * 7 }, (_, i) => addDays(start, i)),
    previous: `${addDays(first, -1).slice(0, 7)}-01`,
    next: nextMonth,
  };
}

export function rangeLabel(view: View, days: string[], date: string): string {
  const short = (d: string) => formatDate(d, { month: 'short', day: 'numeric' });
  if (view === 'day') return formatDate(date, { weekday: 'long', month: 'short', day: 'numeric' });
  if (view === 'month') return formatDate(date, { month: 'long', year: 'numeric' });
  return `${short(days[0]!)} to ${short(days.at(-1)!)}`;
}

export function useCalendar(days: string[]) {
  const from = days[0]!;
  const to = addDays(days.at(-1)!, 1);
  return useQuery({
    queryKey: ['calendar', from, to],
    queryFn: () => api<CalendarResponse>(`/calendar?from=${from}&to=${to}`),
    placeholderData: keepPreviousData,
    refetchInterval: 5 * 60_000,
  });
}

/** Events for each date, with one person's filter applied. Events for everyone always show. */
export function byDay(events: CalendarEvent[], timeZone: string, filter: string | null) {
  const map = new Map<string, CalendarEvent[]>();
  for (const event of events) {
    if (filter && event.memberId !== null && event.memberId !== filter) continue;
    for (const day of daysOf(event, timeZone)) map.set(day, [...(map.get(day) ?? []), event]);
  }
  return map;
}

const clock = (instant: string, timeZone: string) =>
  new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit' }).format(new Date(instant));

/** "4:15" in a column, "4:15 PM to 5:00 PM" where there is room. Empty for all-day events. */
export const shortTime = (event: CalendarEvent, timeZone: string) =>
  event.allDay ? '' : clock(event.start, timeZone).replace(/\s?[AP]M/, '');

export function longTime(event: CalendarEvent, timeZone: string): string {
  if (event.allDay) return 'All day';
  if (event.end === event.start) return clock(event.start, timeZone);
  return `${clock(event.start, timeZone)} to ${clock(event.end, timeZone)}`;
}

export const whoOf = (event: CalendarEvent, members: Member[]) => members.find((m) => m.id === event.memberId);

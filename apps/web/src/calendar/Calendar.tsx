import { type CalendarEvent, type CalendarResponse, dateIn, type Member, type Settings } from '@hub/shared';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Plus, RefreshCw, TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { useNow } from '../hooks';
import { byDay, period, rangeLabel, useCalendar, type View } from './data';
import { EventDetail } from './EventDetail';
import { blankEvent, type FormStart } from './EventForm';
import { Who } from './Who';
import { AgendaView, DayView, MonthView, type ViewProps, WeekView } from './views';

const VIEWS: { id: View; label: string }[] = [
  { id: 'day', label: 'Today' },
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
  { id: 'agenda', label: 'Agenda' },
];
const STALE_MS = 20 * 60_000;

export interface CalendarState {
  view: View;
  /** null follows today. */
  date: string | null;
  filter: string | null;
}
export const HOME_STATE: CalendarState = { view: 'week', date: null, filter: null };

/** Says when outside calendars stopped updating, and why. */
function Freshness({
  sources,
  now,
  timeZone,
}: {
  sources: CalendarResponse['sources'];
  now: number;
  timeZone: string;
}) {
  const behind = sources.filter((s) => s.status !== 'ok' || !s.lastOkAt || now - Date.parse(s.lastOkAt) > STALE_MS);
  if (!behind.length) return null;
  const when = (at: string) =>
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(at));
  return (
    <div className="stale" role="status">
      {behind.map((s) => (
        <p key={s.id}>
          <TriangleAlert /> {s.label}:{' '}
          {s.status === 'auth_failed' && 'Apple refused the password. A parent enters a new one in Settings. '}
          {s.lastOkAt ? `Last updated ${when(s.lastOkAt)}.` : 'Not updated yet.'}
        </p>
      ))}
    </div>
  );
}

interface Props {
  members: Member[];
  settings: Settings;
  state: CalendarState;
  onState(state: CalendarState): void;
  onForm(form: FormStart): void;
}

export function Calendar({ members, settings, state, onState, onForm }: Props) {
  const client = useQueryClient();
  const clock = useNow(30_000);
  const today = dateIn(settings.timeZone, clock);
  const date = state.date ?? today;
  const { days, previous, next } = period(state.view, date);
  const query = useCalendar(days);
  const [detail, setDetail] = useState<CalendarEvent>();
  const [removed, setRemoved] = useState<{ title: string; path: string }>();
  const [refreshing, setRefreshing] = useState(false);
  const swipe = useRef<{ x: number; y: number }>(null);

  useEffect(() => {
    if (!removed) return;
    const timer = window.setTimeout(() => setRemoved(undefined), 10_000);
    return () => window.clearTimeout(timer);
  }, [removed]);

  const go = (to: string) => onState({ ...state, date: to === today ? null : to });
  const reload = () => client.invalidateQueries({ queryKey: ['calendar'] });

  const remove = async (event: CalendarEvent, occurrence: string | undefined) => {
    setDetail(undefined);
    const query = occurrence ? `?occurrence=${encodeURIComponent(occurrence)}` : '';
    await api(`/hub-events/${event.hub!.id}${query}`, 'DELETE');
    setRemoved({ title: event.title, path: `/hub-events/${event.hub!.id}/restore${query}` });
    await reload();
  };
  const undo = async () => {
    await api(removed!.path, 'POST');
    setRemoved(undefined);
    await reload();
  };
  const refresh = async () => {
    setRefreshing(true);
    await api('/calendar/refresh', 'POST').catch(() => undefined);
    await reload();
    setRefreshing(false);
  };

  const view: ViewProps = {
    days,
    date,
    today,
    members,
    timeZone: settings.timeZone,
    events: byDay(query.data?.events ?? [], settings.timeZone, state.filter),
    onDay: (d) => onState({ ...state, view: 'day', date: d === today ? null : d }),
    onEvent: setDetail,
  };
  const Body = { day: DayView, week: WeekView, month: MonthView, agenda: AgendaView }[state.view];
  const onToday = days.includes(today) && (state.view !== 'agenda' || date === today);

  return (
    <>
      <div className="bar">
        <div className="views" role="group" aria-label="View">
          {VIEWS.map((v) => (
            <button
              type="button"
              key={v.id}
              aria-pressed={state.view === v.id}
              // The Today tab always comes back to today.
              onClick={() => onState({ ...state, view: v.id, date: v.id === 'day' ? null : state.date })}
            >
              {v.label}
            </button>
          ))}
        </div>
        <button type="button" aria-label="Earlier" onClick={() => go(previous)}>
          <ChevronLeft />
        </button>
        <button type="button" aria-label="Later" onClick={() => go(next)}>
          <ChevronRight />
        </button>
        {onToday ? (
          <span className="range">{rangeLabel(state.view, days, date)}</span>
        ) : (
          <button type="button" className="range" onClick={() => go(today)}>
            {rangeLabel(state.view, days, date)}. Back to today
          </button>
        )}
        <div className="people">
          {members.map((m) => (
            <button
              type="button"
              key={m.id}
              aria-label={m.name}
              aria-pressed={state.filter === m.id}
              onClick={() => onState({ ...state, filter: state.filter === m.id ? null : m.id })}
            >
              <Who member={m} />
              <span>{m.name}</span>
            </button>
          ))}
        </div>
        {!!query.data?.sources.length && (
          <button type="button" aria-label="Refresh calendars" disabled={refreshing} onClick={() => void refresh()}>
            <RefreshCw />
          </button>
        )}
        <button type="button" className="add" onClick={() => onForm({ input: blankEvent(date, state.filter) })}>
          <Plus /> <span>Add event</span>
        </button>
      </div>
      <main
        className="calendar"
        onPointerDown={(e) => (swipe.current = { x: e.clientX, y: e.clientY })}
        onPointerUp={(e) => {
          const from = swipe.current;
          swipe.current = null;
          if (!from) return;
          const dx = e.clientX - from.x;
          // A sideways drag changes dates. A mostly vertical one scrolls.
          if (Math.abs(dx) > 80 && Math.abs(dx) > 2 * Math.abs(e.clientY - from.y)) {
            // Keep the drag from also pressing whatever it ended on.
            const swallow = (click: Event) => click.stopPropagation();
            window.addEventListener('click', swallow, { capture: true, once: true });
            window.setTimeout(() => window.removeEventListener('click', swallow, true));
            go(dx < 0 ? next : previous);
          }
        }}
        onPointerCancel={() => (swipe.current = null)}
      >
        {query.data && <Freshness sources={query.data.sources} now={clock.getTime()} timeZone={settings.timeZone} />}
        {query.isPending && <p className="empty">Loading the calendar…</p>}
        {query.isError && !query.data && <p className="empty">Cannot load the calendar. Trying again.</p>}
        {query.data && <Body {...view} />}
      </main>
      {detail && (
        <EventDetail
          event={detail}
          members={members}
          timeZone={settings.timeZone}
          onClose={() => setDetail(undefined)}
          onEdit={() => onForm({ id: detail.hub!.id, input: detail.hub!.input })}
          onRemove={(occurrence) => void remove(detail, occurrence)}
        />
      )}
      {removed && (
        <div className="undo" role="status">
          <span>Removed {removed.title}</span>
          <button type="button" onClick={() => void undo()}>
            Undo
          </button>
        </div>
      )}
    </>
  );
}

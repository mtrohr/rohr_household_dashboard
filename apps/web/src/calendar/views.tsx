import { type CalendarEvent, formatDate, type Member } from '@hub/shared';
import { Fragment } from 'react';
import { useIsPhone, useMedia } from '../hooks';
import { longTime, shortTime, whoOf } from './data';
import { Who } from './Who';

export interface ViewProps {
  days: string[];
  date: string;
  today: string;
  events: Map<string, CalendarEvent[]>;
  members: Member[];
  timeZone: string;
  onDay(date: string): void;
  onEvent(event: CalendarEvent): void;
}

const whoName = (event: CalendarEvent, members: Member[]) => whoOf(event, members)?.name ?? 'Everyone';

/** A full-size row that opens the event. */
function Row({
  event,
  members,
  timeZone,
  onEvent,
}: { event: CalendarEvent } & Pick<ViewProps, 'members' | 'timeZone' | 'onEvent'>) {
  return (
    <button type="button" className="event-row" onClick={() => onEvent(event)}>
      <Who member={whoOf(event, members)} />
      <span className="when">{longTime(event, timeZone)}</span>
      <span className="what">
        {event.title}
        {event.location && <small>{event.location}</small>}
      </span>
      <small className="whom">{whoName(event, members)}</small>
    </button>
  );
}

export function DayView({ date, events, members, timeZone, onEvent }: ViewProps) {
  const list = events.get(date) ?? [];
  return (
    <div className="event-list">
      {list.length === 0 && <p className="empty">Nothing on this day.</p>}
      {list.map((event) => (
        <Row key={event.key} event={event} members={members} timeZone={timeZone} onEvent={onEvent} />
      ))}
    </div>
  );
}

export function AgendaView({ days, today, events, members, timeZone, onEvent }: ViewProps) {
  const busy = days.filter((d) => events.has(d));
  return (
    <div className="event-list">
      {busy.length === 0 && <p className="empty">Nothing in these 30 days.</p>}
      {busy.map((date) => (
        <Fragment key={date}>
          <h2 className="agenda-date">
            {formatDate(date, { weekday: 'long', month: 'long', day: 'numeric' })}
            {date === today && <span>Today</span>}
          </h2>
          {events.get(date)!.map((event) => (
            <Row key={event.key} event={event} members={members} timeZone={timeZone} onEvent={onEvent} />
          ))}
        </Fragment>
      ))}
    </div>
  );
}

/** One compact line in a week column or month cell. The whole column or cell is the target. */
function Line({ event, members, timeZone }: { event: CalendarEvent } & Pick<ViewProps, 'members' | 'timeZone'>) {
  return (
    <span className="event-line">
      <Who member={whoOf(event, members)} />
      <span className="what">
        <b>{shortTime(event, timeZone)}</b> {event.title}
        <span className="sr-only">, {whoName(event, members)}</span>
      </span>
    </span>
  );
}

const dayName = (date: string) => formatDate(date, { weekday: 'long', month: 'long', day: 'numeric' });

export function WeekView({ days, today, events, members, timeZone, onDay, onEvent }: ViewProps) {
  const phone = useIsPhone();
  return (
    <div className="week">
      {days.map((date) => (
        <section
          key={date}
          className={date === today ? 'day today' : 'day'}
          aria-current={date === today ? 'date' : undefined}
          aria-label={dayName(date)}
        >
          <button type="button" className="day-head" aria-label={`Open ${dayName(date)}`} onClick={() => onDay(date)}>
            <span className="num">{formatDate(date, { day: 'numeric' })}</span>
            {formatDate(date, { weekday: 'short' })}
            {/* A busy column scrolls, so say how much it holds. */}
            {(events.get(date)?.length ?? 0) > BUSY && <span className="count">{events.get(date)!.length} events</span>}
          </button>
          {phone ? (
            <div className="day-rows">
              {events.get(date)?.map((event) => (
                <Row key={event.key} event={event} members={members} timeZone={timeZone} onEvent={onEvent} />
              ))}
            </div>
          ) : (
            // The wall opens the day from anywhere in the column.
            <div className="day-body" onClick={() => onDay(date)}>
              {events.get(date)?.map((event) => (
                <Line key={event.key} event={event} members={members} timeZone={timeZone} />
              ))}
            </div>
          )}
        </section>
      ))}
    </div>
  );
}

/** More events than this may not all fit in a week column. */
const BUSY = 6;

export function MonthView({ days, date, today, events, members, timeZone, onDay }: ViewProps) {
  // A short screen has room for one line in each cell.
  const shown = useMedia('(max-height: 900px)') ? 1 : 3;
  return (
    <div className="month" style={{ gridTemplateRows: `auto repeat(${days.length / 7}, minmax(0, 1fr))` }}>
      {days.slice(0, 7).map((d) => (
        <span key={d} className="weekday">
          {formatDate(d, { weekday: 'short' })}
        </span>
      ))}
      {days.map((d) => {
        const list = events.get(d) ?? [];
        const names = ['cell', d === today ? 'today' : '', d.slice(0, 7) === date.slice(0, 7) ? '' : 'outside'];
        return (
          <button
            type="button"
            key={d}
            className={names.join(' ').trim()}
            aria-label={`${dayName(d)}, ${list.length} ${list.length === 1 ? 'event' : 'events'}`}
            onClick={() => onDay(d)}
          >
            <span className="cell-head">
              <span className="num">{formatDate(d, { day: 'numeric' })}</span>
              {list.length > shown && <span className="more">{list.length - shown} more</span>}
            </span>
            {list.slice(0, shown).map((event) => (
              <Line key={event.key} event={event} members={members} timeZone={timeZone} />
            ))}
          </button>
        );
      })}
    </div>
  );
}

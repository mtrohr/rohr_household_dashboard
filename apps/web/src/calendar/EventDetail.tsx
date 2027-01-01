import { addDays, type CalendarEvent, formatDate, type Member } from '@hub/shared';
import { longTime, whoOf } from './data';
import { Who } from './Who';

const dayLabel = (date: string) => formatDate(date, { weekday: 'long', month: 'long', day: 'numeric' });

interface Props {
  event: CalendarEvent;
  members: Member[];
  timeZone: string;
  onClose(): void;
  onEdit(): void;
  onRemove(occurrence: string | undefined): void;
}

export function EventDetail({ event, members, timeZone, onClose, onEdit, onRemove }: Props) {
  const who = whoOf(event, members);
  const first = event.allDay
    ? event.start
    : new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date(event.start));
  const last = event.allDay ? addDays(event.end, -1) : first;
  const repeats = event.hub?.repeats;
  return (
    <div className="overlay">
      <div className="dialog detail" role="dialog" aria-label={event.title}>
        <h2>{event.title}</h2>
        <p>
          {dayLabel(first)}
          {last !== first && ` to ${dayLabel(last)}`}
          <br />
          {longTime(event, timeZone)}
        </p>
        <p className="person">
          <Who member={who} /> {who?.name ?? 'Everyone'}
        </p>
        {event.location && <p>{event.location}</p>}
        {event.notes && <p className="notes">{event.notes}</p>}
        <small>{event.hub ? 'From Family Hub' : `From ${event.source}. Change it in the calendar it came from.`}</small>
        <div className="actions">
          {event.hub && (
            <>
              <button type="button" onClick={onEdit}>
                Change
              </button>
              {repeats && (
                <button type="button" onClick={() => onRemove(event.hub!.occurrence)}>
                  Remove this date
                </button>
              )}
              <button type="button" onClick={() => onRemove(undefined)}>
                {repeats ? 'Remove all dates' : 'Remove'}
              </button>
            </>
          )}
          <button type="button" className="primary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

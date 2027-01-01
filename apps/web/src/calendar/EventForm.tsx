import { addDays, formatDate, type HubEventInput, hubEventSchema, type Member, type Repeat } from '@hub/shared';
import { type ReactNode, useState } from 'react';
import { api, ApiError } from '../api';
import { DatePicker, timeLabel, TimePicker } from './pickers';
import { Who } from './Who';

export interface FormStart {
  /** Set when changing an event. */
  id?: string;
  input: HubEventInput;
}

export const blankEvent = (date: string, memberId: string | null): HubEventInput => ({
  title: '',
  memberId,
  allDay: false,
  startDate: date,
  endDate: date,
  startTime: '17:00',
  endTime: '18:00',
  repeat: 'none',
  until: null,
  location: '',
  notes: '',
});

const REPEATS: [Repeat, string][] = [
  ['none', 'Never'],
  ['daily', 'Daily'],
  ['weekly', 'Weekly'],
  ['biweekly', 'Every 2 weeks'],
  ['monthly', 'Monthly'],
  ['yearly', 'Yearly'],
];

const minutes = (date: string, time: string) => Date.parse(`${date}T${time}:00Z`) / 60_000;
const dayLabel = (date: string) => formatDate(date, { weekday: 'short', month: 'short', day: 'numeric' });

/** Moves the end with the start, so an event keeps its length. */
function withStart(input: HubEventInput, startDate: string, startTime: string): HubEventInput {
  const length =
    minutes(input.endDate, input.endTime ?? '00:00') - minutes(input.startDate, input.startTime ?? '00:00');
  const end = new Date((minutes(startDate, startTime) + length) * 60_000).toISOString();
  return { ...input, startDate, startTime, endDate: end.slice(0, 10), endTime: end.slice(11, 16) };
}

function Field({
  label,
  value,
  open,
  onToggle,
  children,
}: {
  label: string;
  value: string;
  open: boolean;
  onToggle(): void;
  children: ReactNode;
}) {
  return (
    <div className="field">
      <button type="button" className="field-button" aria-expanded={open} onClick={onToggle}>
        <small>{label}</small>
        {value}
      </button>
      {open && children}
    </div>
  );
}

export function EventForm({
  start,
  members,
  onDirty,
  onClose,
}: {
  start: FormStart;
  members: Member[];
  onDirty(dirty: boolean): void;
  onClose(saved?: string): void;
}) {
  const [input, setInput] = useState(start.input);
  const [open, setOpen] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (next: HubEventInput) => {
    setInput(next);
    onDirty(next.title.trim() !== '');
  };
  const toggle = (name: string) => setOpen(open === name ? '' : name);

  const save = async () => {
    const parsed = hubEventSchema.safeParse(input);
    if (!parsed.success) {
      setError(input.title.trim() ? (parsed.error.issues[0]?.message ?? 'Check the form.') : 'Give the event a name.');
      return;
    }
    setSaving(true);
    try {
      await api(start.id ? `/hub-events/${start.id}` : '/hub-events', start.id ? 'PUT' : 'POST', parsed.data);
      onClose(parsed.data.startDate);
    } catch (e) {
      setError(e instanceof ApiError ? 'That did not save.' : 'Cannot reach the server.');
      setSaving(false);
    }
  };

  return (
    <main className="page">
      <div className="title">
        <h1>{start.id ? 'Change event' : 'New event'}</h1>
        <button type="button" onClick={() => onClose()}>
          Cancel
        </button>
      </div>
      {start.id && input.repeat !== 'none' && <p>Changes apply to every date in the series.</p>}
      <div className="editor">
        <label>
          Name
          <input
            type="text"
            maxLength={200}
            value={input.title}
            onChange={(e) => set({ ...input, title: e.target.value })}
          />
        </label>
        <fieldset>
          <legend>Who</legend>
          <div className="choices">
            {[undefined, ...members].map((m) => (
              <button
                type="button"
                key={m?.id ?? 'all'}
                aria-pressed={input.memberId === (m?.id ?? null)}
                onClick={() => set({ ...input, memberId: m?.id ?? null })}
              >
                <Who member={m} />
                {m?.name ?? 'Everyone'}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="choices">
          <button type="button" aria-pressed={input.allDay} onClick={() => set({ ...input, allDay: !input.allDay })}>
            All day
          </button>
        </div>
        <Field
          label={input.allDay ? 'First day' : 'Date'}
          value={dayLabel(input.startDate)}
          open={open === 'date'}
          onToggle={() => toggle('date')}
        >
          <DatePicker
            value={input.startDate}
            onPick={(date) => {
              set(withStart(input, date, input.startTime!));
              setOpen('');
            }}
          />
        </Field>
        {input.allDay ? (
          <Field
            label="Last day"
            value={dayLabel(input.endDate)}
            open={open === 'last'}
            onToggle={() => toggle('last')}
          >
            <DatePicker
              value={input.endDate}
              onPick={(endDate) => {
                set({ ...input, endDate });
                setOpen('');
              }}
            />
          </Field>
        ) : (
          <div className="choices top">
            <Field
              label="Starts"
              value={timeLabel(input.startTime!)}
              open={open === 'start'}
              onToggle={() => toggle('start')}
            >
              <TimePicker value={input.startTime!} onPick={(time) => set(withStart(input, input.startDate, time))} />
            </Field>
            <Field label="Ends" value={timeLabel(input.endTime!)} open={open === 'end'} onToggle={() => toggle('end')}>
              <TimePicker
                value={input.endTime!}
                // An end before the start means the event runs past midnight.
                onPick={(endTime) =>
                  set({
                    ...input,
                    endTime,
                    endDate: endTime < input.startTime! ? addDays(input.startDate, 1) : input.startDate,
                  })
                }
              />
            </Field>
          </div>
        )}
        <fieldset>
          <legend>Repeats</legend>
          <div className="choices">
            {REPEATS.map(([repeat, label]) => (
              <button
                type="button"
                key={repeat}
                aria-pressed={input.repeat === repeat}
                onClick={() => set({ ...input, repeat, until: repeat === 'none' ? null : input.until })}
              >
                {label}
              </button>
            ))}
          </div>
        </fieldset>
        {input.repeat !== 'none' && (
          <Field
            label="Repeat until"
            value={input.until ? dayLabel(input.until) : 'No end'}
            open={open === 'until'}
            onToggle={() => toggle('until')}
          >
            <button
              type="button"
              onClick={() => {
                set({ ...input, until: null });
                setOpen('');
              }}
            >
              No end
            </button>
            <DatePicker
              value={input.until ?? input.startDate}
              onPick={(until) => {
                set({ ...input, until });
                setOpen('');
              }}
            />
          </Field>
        )}
        <label>
          Place (optional)
          <input
            type="text"
            maxLength={200}
            value={input.location}
            onChange={(e) => set({ ...input, location: e.target.value })}
          />
        </label>
        <label>
          Notes (optional)
          <input
            type="text"
            maxLength={2000}
            value={input.notes}
            onChange={(e) => set({ ...input, notes: e.target.value })}
          />
        </label>
        <p className="error" role="alert">
          {error}
        </p>
        <button type="button" className="primary" disabled={saving} onClick={() => void save()}>
          Save event
        </button>
      </div>
    </main>
  );
}

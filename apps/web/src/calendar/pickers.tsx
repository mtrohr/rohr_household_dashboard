import { formatDate } from '@hub/shared';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { period } from './data';

/** Taps instead of typing. The browser's own date and time controls are unusable on the wall. */
export function DatePicker({ value, onPick }: { value: string; onPick(date: string): void }) {
  const [shown, setShown] = useState(value);
  const { days, previous, next } = period('month', shown);
  return (
    <div className="picker date-picker">
      <div className="picker-title">
        <button type="button" aria-label="Previous month" onClick={() => setShown(previous)}>
          <ChevronLeft />
        </button>
        <strong>{formatDate(shown, { month: 'long', year: 'numeric' })}</strong>
        <button type="button" aria-label="Next month" onClick={() => setShown(next)}>
          <ChevronRight />
        </button>
      </div>
      <div className="date-grid">
        {days.map((d) => (
          <button
            type="button"
            key={d}
            className={d.slice(0, 7) === shown.slice(0, 7) ? '' : 'outside'}
            aria-label={formatDate(d, { month: 'long', day: 'numeric' })}
            aria-pressed={d === value}
            onClick={() => onPick(d)}
          >
            {formatDate(d, { day: 'numeric' })}
          </button>
        ))}
      </div>
    </div>
  );
}

const pad = (n: number) => String(n).padStart(2, '0');

export const timeLabel = (time: string) => {
  const [h, m] = time.split(':').map(Number) as [number, number];
  return `${h % 12 || 12}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`;
};

export function TimePicker({ value, onPick }: { value: string; onPick(time: string): void }) {
  const [hour, minute] = value.split(':').map(Number) as [number, number];
  const pm = hour >= 12;
  const set = (h: number, m: number) => onPick(`${pad(h)}:${pad(m)}`);
  return (
    <div className="picker">
      <div className="hours" role="group" aria-label="Hour">
        {Array.from({ length: 12 }, (_, i) => i + 1).map((h) => (
          <button
            type="button"
            key={h}
            aria-pressed={(hour % 12 || 12) === h}
            onClick={() => set((h % 12) + (pm ? 12 : 0), minute)}
          >
            {h}
          </button>
        ))}
      </div>
      <div className="choices" role="group" aria-label="Minutes">
        {[0, 15, 30, 45].map((m) => (
          <button type="button" key={m} aria-pressed={minute === m} onClick={() => set(hour, m)}>
            :{pad(m)}
          </button>
        ))}
        <button type="button" onClick={() => set(hour, (minute + 5) % 60)}>
          Plus 5 min
        </button>
      </div>
      <div className="choices">
        {['AM', 'PM'].map((half) => (
          <button
            type="button"
            key={half}
            aria-pressed={pm === (half === 'PM')}
            onClick={() => set((hour % 12) + (half === 'PM' ? 12 : 0), minute)}
          >
            {half}
          </button>
        ))}
      </div>
    </div>
  );
}

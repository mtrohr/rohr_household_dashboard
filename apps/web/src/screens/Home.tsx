import { addDays, dateIn, formatDate, type Member, type Settings, weekOf } from '@hub/shared';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Images,
  ListChecks,
  Settings as Gear,
  ShoppingCart,
  Utensils,
} from 'lucide-react';
import { useRef } from 'react';
import { Mark } from '../components/Mark';
import { useNow } from '../hooks';

export type Section = 'calendar' | 'chores' | 'lists' | 'meals' | 'photos' | 'settings';

export const NAV = [
  { id: 'chores', label: 'Chores', icon: ListChecks },
  { id: 'lists', label: 'Lists', icon: ShoppingCart },
  { id: 'meals', label: 'Meals', icon: Utensils },
  { id: 'photos', label: 'Photos', icon: Images },
  { id: 'settings', label: 'Settings', icon: Gear },
] as const;

interface Props {
  members: Member[] | undefined;
  settings: Settings;
  week: number;
  filter: string | null;
  onWeek(week: number): void;
  onFilter(memberId: string | null): void;
  onOpen(section: Section): void;
}

export function Header({ timeZone }: { timeZone: string }) {
  const now = useNow();
  const time = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit' })
    .format(now)
    .replace(/\s?[AP]M/, '');
  return (
    <header className="masthead">
      <div className="clock">{time}</div>
      <div className="today-date">
        {formatDate(dateIn(timeZone, now), { weekday: 'long', month: 'long', day: 'numeric' })}
      </div>
      <div className="weather">Weather is not set up</div>
    </header>
  );
}

export function Home({ members, settings, week, filter, onWeek, onFilter, onOpen }: Props) {
  const today = dateIn(settings.timeZone, useNow(30_000));
  const days = weekOf(addDays(today, week * 7));
  const kids = members?.filter((m) => m.role === 'kid') ?? [];
  const swipeStart = useRef<number>(null);

  return (
    <div className="home">
      <Header timeZone={settings.timeZone} />
      <div className="bar">
        <button type="button" aria-label="Previous week" onClick={() => onWeek(week - 1)}>
          <ChevronLeft />
        </button>
        <button type="button" onClick={() => onWeek(0)}>
          <CalendarDays /> This week
        </button>
        <button type="button" aria-label="Next week" onClick={() => onWeek(week + 1)}>
          <ChevronRight />
        </button>
        <span className="range">
          {formatDate(days[0]!, { month: 'short', day: 'numeric' })} to{' '}
          {formatDate(days[6]!, { month: 'short', day: 'numeric' })}
        </span>
        <div className="people">
          {members?.map((m) => (
            <button
              type="button"
              key={m.id}
              aria-label={m.name}
              aria-pressed={filter === m.id}
              onClick={() => onFilter(filter === m.id ? null : m.id)}
            >
              <Mark member={m} />
              <span>{m.name}</span>
            </button>
          ))}
        </div>
      </div>
      <main
        className="week"
        onPointerDown={(e) => (swipeStart.current = e.clientX)}
        onPointerUp={(e) => {
          const dx = e.clientX - (swipeStart.current ?? e.clientX);
          if (Math.abs(dx) > 80) onWeek(week + (dx < 0 ? 1 : -1));
        }}
      >
        {days.map((date) => (
          <section
            key={date}
            className={date === today ? 'day today' : 'day'}
            aria-current={date === today ? 'date' : undefined}
          >
            <h2>
              {formatDate(date, { day: 'numeric' })}
              <span>{formatDate(date, { weekday: 'short' })}</span>
            </h2>
          </section>
        ))}
        <p className="empty">No calendars are connected. Calendar sync arrives in phase 2.</p>
      </main>
      <footer>
        <div className="kids">
          {members === undefined && <p className="empty">Loading your family…</p>}
          {kids.map((kid) => (
            <section key={kid.id}>
              <h3>
                <Mark member={kid} /> {kid.name}
              </h3>
              <p>No chores yet</p>
            </section>
          ))}
        </div>
        <div className="side">
          <div className="dinner">
            <small>Dinner tonight</small>
            <h3>Nothing planned</h3>
          </div>
          <nav>
            {NAV.map(({ id, label, icon: Icon }) => (
              <button type="button" key={id} onClick={() => onOpen(id)}>
                <Icon />
                {label}
              </button>
            ))}
          </nav>
        </div>
      </footer>
    </div>
  );
}

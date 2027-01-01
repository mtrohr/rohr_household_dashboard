import { dateIn, formatDate, type Member, type Settings } from '@hub/shared';
import { Images, ListChecks, Settings as Gear, ShoppingCart, Utensils } from 'lucide-react';
import { Calendar, type CalendarState } from '../calendar/Calendar';
import type { FormStart } from '../calendar/EventForm';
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
  calendar: CalendarState;
  onCalendar(state: CalendarState): void;
  onForm(form: FormStart): void;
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

export function Home({ members, settings, calendar, onCalendar, onForm, onOpen }: Props) {
  const kids = members?.filter((m) => m.role === 'kid') ?? [];

  return (
    <div className={`home view-${calendar.view}`}>
      <Header timeZone={settings.timeZone} />
      <Calendar members={members ?? []} settings={settings} state={calendar} onState={onCalendar} onForm={onForm} />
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

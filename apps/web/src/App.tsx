import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { api, queries } from './api';
import { HOME_STATE } from './calendar/Calendar';
import { EventForm, type FormStart } from './calendar/EventForm';
import { Keyboard } from './components/Keyboard';
import { PinDialog } from './components/PinDialog';
import { isKiosk, useIdle, useLiveUpdates, useVersionReload } from './hooks';
import { Home, NAV, type Section } from './screens/Home';
import { Pair } from './screens/Pair';
import { Settings } from './screens/Settings';
import { Setup } from './screens/Setup';

const DEFAULTS = { timeZone: 'America/Chicago', uiScale: 1, homeIdleSeconds: 180 };
const ARRIVES: Record<string, string> = {
  chores: 'Chores arrive in phase 3.',
  lists: 'Shopping lists arrive in phase 6.',
  meals: 'Meal plans arrive in phase 7.',
  photos: 'Photos arrive in phase 4.',
};

export function App() {
  useVersionReload();
  const client = useQueryClient();
  const status = useQuery({ ...queries.status, refetchInterval: (q) => (q.state.status === 'error' ? 3000 : false) });
  const paired = status.data?.paired === true;
  const session = useQuery({ ...queries.session, enabled: paired });
  const members = useQuery({ ...queries.members, enabled: paired });
  const settings = useQuery({ ...queries.settings, enabled: paired }).data ?? DEFAULTS;
  const online = useLiveUpdates(paired);

  const [section, setSection] = useState<Section>('calendar');
  const [calendar, setCalendar] = useState(HOME_STATE);
  const [form, setForm] = useState<FormStart | null>(null);
  const [dirty, setDirty] = useState(false);
  const [askPin, setAskPin] = useState(false);

  const wall = isKiosk() || session.data?.deviceKind === 'wall';

  useEffect(() => {
    document.documentElement.style.fontSize = `${16 * settings.uiScale}px`;
    document.body.classList.toggle('wall', wall);
  }, [settings.uiScale, wall]);

  const goHome = useCallback(() => {
    setSection('calendar');
    setCalendar(HOME_STATE);
    setForm(null);
    setDirty(false);
    setAskPin(false);
    void api('/auth/lock', 'POST').catch(() => undefined);
  }, []);
  useIdle(settings.homeIdleSeconds, () => {
    // A half-typed event stays on screen.
    if (paired && wall && !dirty) goHome();
  });

  if (!status.data) {
    return (
      <main className="page narrow">
        <p>{status.isError ? 'Cannot reach the server. Trying again.' : 'Loading…'}</p>
      </main>
    );
  }

  const screen = () => {
    if (status.data.needsSetup) return <Setup />;
    if (!paired) return <Pair />;
    if (section === 'settings') {
      return <Settings members={members.data ?? []} settings={settings} onClose={goHome} />;
    }
    if (section !== 'calendar') {
      return (
        <main className="page">
          <div className="title">
            <h1>{NAV.find((n) => n.id === section)?.label}</h1>
            <button type="button" className="primary" onClick={goHome}>
              Home
            </button>
          </div>
          <p>{ARRIVES[section]}</p>
        </main>
      );
    }
    if (form) {
      return (
        <EventForm
          start={form}
          members={members.data ?? []}
          onDirty={setDirty}
          onClose={(saved) => {
            setForm(null);
            setDirty(false);
            // Show the day the event landed on.
            if (saved && calendar.view === 'day') setCalendar({ ...calendar, date: saved });
            void client.invalidateQueries({ queryKey: ['calendar'] });
          }}
        />
      );
    }
    return (
      <Home
        members={members.data}
        settings={settings}
        calendar={calendar}
        onCalendar={setCalendar}
        onForm={setForm}
        onOpen={(next) => (next === 'settings' ? setAskPin(true) : setSection(next))}
      />
    );
  };

  return (
    <>
      {!online && (
        <p className="offline" role="status">
          Cannot reach the server. Showing what was last loaded.
        </p>
      )}
      {screen()}
      {askPin && (
        <PinDialog
          onClose={() => setAskPin(false)}
          onDone={() => {
            setAskPin(false);
            setSection('settings');
          }}
        />
      )}
      {wall && <Keyboard />}
    </>
  );
}

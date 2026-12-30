import { type DeviceKind, pinSchema } from '@hub/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, ApiError } from '../api';
import { initialOf, type MemberDraft, MemberFields, newDraft } from '../components/MemberFields';
import { isKiosk } from '../hooks';

const ZONES = Intl.supportedValuesOf('timeZone');

const problem = (d: MemberDraft) =>
  !d.name.trim() ? 'Add a name' : d.role === 'parent' && !pinSchema.safeParse(d.pin).success ? 'Add a PIN' : null;

export function Setup() {
  const client = useQueryClient();
  const wall = isKiosk();
  const [people, setPeople] = useState<MemberDraft[]>([newDraft(0, 'parent')]);
  const [editing, setEditing] = useState(0);
  const [timeZone, setTimeZone] = useState('America/Chicago');
  const [kind, setKind] = useState<DeviceKind>(wall ? 'wall' : 'phone');
  const [deviceName, setDeviceName] = useState(wall ? 'Kitchen wall' : 'My phone');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const hasParent = people.some((p) => p.role === 'parent');
  const ready = hasParent && people.every((p) => !problem(p)) && deviceName.trim() !== '';

  const add = () => {
    setPeople([...people, newDraft(people.length, 'kid')]);
    setEditing(people.length);
  };

  const uploadPhotos = async () => {
    const withPhotos = people.filter((p) => p.photo);
    const parent = people.find((p) => p.role === 'parent')!;
    if (!withPhotos.length) return;
    const members = await api<{ id: string; name: string }[]>('/members');
    const idOf = (name: string) => members.find((m) => m.name === name.trim())?.id;
    await api('/auth/pin', 'POST', { memberId: idOf(parent.name), pin: parent.pin });
    for (const person of withPhotos) await api(`/members/${idOf(person.name)}/photo`, 'PUT', person.photo);
    await api('/auth/lock', 'POST');
  };

  const finish = async () => {
    setBusy(true);
    setError('');
    try {
      await api('/setup', 'POST', {
        members: people.map((p, sort) => ({
          name: p.name,
          color: p.color,
          initial: initialOf(p.name),
          role: p.role,
          sort,
          ...(p.role === 'parent' ? { pin: p.pin } : {}),
        })),
        timeZone,
        device: { name: deviceName, kind },
      });
      // A photo that fails to upload must not block setup. You add it again in Settings.
      await uploadPhotos().catch(() => undefined);
      await client.invalidateQueries();
    } catch (e) {
      setError(e instanceof ApiError ? 'Setup failed. Check each field.' : 'Cannot reach the server.');
      setBusy(false);
    }
  };

  return (
    <main className="page">
      <h1>Set up Family Hub</h1>
      <section>
        <h2>Who lives here</h2>
        <ul className="rows">
          {people.map((person, i) => (
            <li key={i}>
              <button type="button" className="row" aria-expanded={editing === i} onClick={() => setEditing(i)}>
                <span className="mark" style={{ background: person.color }}>
                  {initialOf(person.name)}
                </span>
                <span>{person.name || 'New person'}</span>
                <small>{problem(person) ?? (person.role === 'parent' ? 'Parent' : 'Kid')}</small>
              </button>
              {editing === i && (
                <>
                  <MemberFields
                    draft={person}
                    onChange={(next) => setPeople(people.map((p, j) => (j === i ? next : p)))}
                  />
                  {people.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        setPeople(people.filter((_, j) => j !== i));
                        setEditing(0);
                      }}
                    >
                      Remove from list
                    </button>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
        <button type="button" onClick={add}>
          Add another person
        </button>
      </section>
      <section>
        <h2>This screen</h2>
        <label>
          Name
          <input type="text" maxLength={40} value={deviceName} onChange={(e) => setDeviceName(e.target.value)} />
        </label>
        <div className="choices">
          {(['wall', 'phone'] as const).map((k) => (
            <button type="button" key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>
              {k === 'wall' ? 'Wall screen' : 'Phone or computer'}
            </button>
          ))}
        </div>
        <label>
          Home time zone
          <select value={timeZone} onChange={(e) => setTimeZone(e.target.value)}>
            {ZONES.map((zone) => (
              <option key={zone}>{zone}</option>
            ))}
          </select>
        </label>
      </section>
      <p className="error" role="alert">
        {error || (!hasParent ? 'Add at least one parent.' : '')}
      </p>
      <button type="button" className="primary" disabled={!ready || busy} onClick={() => void finish()}>
        Finish setup
      </button>
    </main>
  );
}

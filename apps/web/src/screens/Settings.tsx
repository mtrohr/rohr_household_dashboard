import { type Member, pinSchema, type Settings as HouseholdSettings } from '@hub/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, ApiError, type Device, queries } from '../api';
import { CalendarSettings } from '../calendar/CalendarSettings';
import { Mark } from '../components/Mark';
import { initialOf, type MemberDraft, MemberFields, newDraft } from '../components/MemberFields';

const ERRORS: Record<string, string> = {
  last_parent: 'Keep at least one parent.',
  pin_required: 'The PIN session ended. Go back and unlock again.',
  pin_required_for_parent: 'A parent needs a PIN.',
  unreadable_image: 'That photo cannot be read. Try a JPEG.',
};

export function Settings({
  members,
  settings,
  onClose,
}: {
  members: Member[];
  settings: HouseholdSettings;
  onClose(): void;
}) {
  const client = useQueryClient();
  const { data: devices = [] } = useQuery(queries.devices);
  const [edit, setEdit] = useState<{ id: string | null; draft: MemberDraft } | null>(null);
  const [remove, setRemove] = useState<{ label: string; path: string } | null>(null);
  const [code, setCode] = useState<{ code: string; kind: Device['kind'] }>();
  const [error, setError] = useState('');

  const run = async (action: () => Promise<unknown>) => {
    setError('');
    try {
      await action();
      await client.invalidateQueries();
      return true;
    } catch (e) {
      setError(e instanceof ApiError ? (ERRORS[e.code] ?? 'That did not save.') : 'Cannot reach the server.');
      return false;
    }
  };

  const save = async () => {
    if (!edit) return;
    const { id, draft } = edit;
    const body = {
      name: draft.name,
      color: draft.color,
      initial: initialOf(draft.name),
      role: draft.role,
      ...(draft.role === 'parent' && draft.pin ? { pin: draft.pin } : {}),
    };
    const saved = await run(async () => {
      let memberId = id;
      if (memberId) await api(`/members/${memberId}`, 'PATCH', body);
      else ({ id: memberId } = await api<{ id: string }>('/members', 'POST', { ...body, sort: members.length }));
      if (draft.photo) await api(`/members/${memberId}/photo`, 'PUT', draft.photo);
    });
    if (saved) setEdit(null);
  };

  const needsPin = (draft: MemberDraft, id: string | null) =>
    draft.role === 'parent' && members.find((m) => m.id === id)?.role !== 'parent';
  const valid =
    edit !== null &&
    edit.draft.name.trim() !== '' &&
    (edit.draft.pin ? pinSchema.safeParse(edit.draft.pin).success : !needsPin(edit.draft, edit.id));

  return (
    <main className="page">
      <div className="title">
        <h1>Settings</h1>
        <button type="button" className="primary" onClick={onClose}>
          Lock and go home
        </button>
      </div>
      <p className="error" role="alert">
        {error}
      </p>

      <section>
        <h2>Family</h2>
        <ul className="rows">
          {members.map((m) => (
            <li key={m.id}>
              <button
                type="button"
                className="row"
                aria-expanded={edit?.id === m.id}
                onClick={() =>
                  setEdit({
                    id: m.id,
                    draft: { name: m.name, color: m.color, role: m.role, pin: '', photo: null },
                  })
                }
              >
                <Mark member={m} />
                <span>{m.name}</span>
                <small>{m.role === 'parent' ? 'Parent' : 'Kid'}</small>
              </button>
            </li>
          ))}
        </ul>
        {edit ? (
          <div className="editor">
            <MemberFields
              key={edit.id ?? 'new'}
              draft={edit.draft}
              pinOptional={!needsPin(edit.draft, edit.id)}
              onChange={(draft) => setEdit({ ...edit, draft })}
            />
            <div className="actions">
              {edit.id && (
                <button
                  type="button"
                  onClick={() => setRemove({ label: edit.draft.name, path: `/members/${edit.id}` })}
                >
                  Delete person
                </button>
              )}
              <button type="button" onClick={() => setEdit(null)}>
                Cancel
              </button>
              <button type="button" className="primary" disabled={!valid} onClick={() => void save()}>
                Save
              </button>
            </div>
          </div>
        ) : (
          <button type="button" onClick={() => setEdit({ id: null, draft: newDraft(members.length, 'kid') })}>
            Add a person
          </button>
        )}
      </section>

      <CalendarSettings members={members} />

      <section>
        <h2>Screens and phones</h2>
        <ul className="rows">
          {devices.map((d) => (
            <li key={d.id} className="row">
              <span>{d.name}</span>
              <small>
                {d.kind === 'wall' ? 'Wall screen' : 'Phone or computer'}
                {d.current ? ', this one' : ''}
              </small>
              {!d.current && (
                <button type="button" onClick={() => setRemove({ label: d.name, path: `/devices/${d.id}` })}>
                  Unpair
                </button>
              )}
            </li>
          ))}
        </ul>
        <div className="actions">
          {(['phone', 'wall'] as const).map((kind) => (
            <button
              type="button"
              key={kind}
              onClick={() =>
                void run(async () =>
                  setCode({ ...(await api<{ code: string }>('/pair/codes', 'POST', { kind })), kind }),
                )
              }
            >
              Pair a {kind === 'wall' ? 'wall screen' : 'phone'}
            </button>
          ))}
        </div>
        {code && (
          <p>
            Enter this code on the new {code.kind === 'wall' ? 'wall screen' : 'phone'} within 10 minutes:{' '}
            <strong className="code">{code.code}</strong>
          </p>
        )}
      </section>

      <section>
        <h2>Display size</h2>
        <div className="actions">
          {[
            ['Smaller', -0.05],
            ['Larger', 0.05],
          ].map(([label, step]) => (
            <button
              type="button"
              key={label}
              onClick={() => {
                const uiScale = Math.round((settings.uiScale + Number(step)) * 100) / 100;
                if (uiScale >= 0.6 && uiScale <= 1.6) void run(() => api('/settings', 'PATCH', { uiScale }));
              }}
            >
              {label}
            </button>
          ))}
          <span>{Math.round(settings.uiScale * 100)}%</span>
        </div>
      </section>

      {remove && (
        <div className="overlay">
          <div className="dialog" role="alertdialog" aria-label="Confirm delete">
            <h2>Remove {remove.label} for good?</h2>
            <div className="actions">
              <button type="button" onClick={() => setRemove(null)}>
                Keep
              </button>
              <button
                type="button"
                className="primary"
                onClick={() => {
                  void run(() => api(remove.path, 'DELETE')).then((done) => done && setEdit(null));
                  setRemove(null);
                }}
              >
                Remove
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

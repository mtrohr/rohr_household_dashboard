import type { CalendarAccount, Member } from '@hub/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, ApiError } from '../api';
import { Who } from './Who';

const ERRORS: Record<string, string> = {
  password_refused: 'Apple refused that password. Check the email and the app-specific password.',
  calendar_unreachable: 'That calendar did not answer. Check the address and try again.',
  pin_required: 'The PIN session ended. Go back and unlock again.',
  invalid_input: 'Check what you typed.',
};

const when = (at: string | null) =>
  at ? new Date(at).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }) : 'never';

type Draft = { kind: 'icloud'; username: string; password: string } | { kind: 'ics'; label: string; url: string };

export function CalendarSettings({ members }: { members: Member[] }) {
  const client = useQueryClient();
  const accounts = useQuery({
    queryKey: ['calendar', 'accounts'],
    queryFn: () => api<CalendarAccount[]>('/calendar-accounts'),
  });
  const feed = useQuery({ queryKey: ['calendar', 'feed'], queryFn: () => api<{ active: boolean }>('/feed-tokens') });
  const [draft, setDraft] = useState<Draft>();
  const [password, setPassword] = useState<{ id: string; value: string }>();
  const [pick, setPick] = useState<string>();
  const [remove, setRemove] = useState<CalendarAccount>();
  const [address, setAddress] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (action: () => Promise<unknown>) => {
    setError('');
    setBusy(true);
    try {
      await action();
      return true;
    } catch (e) {
      setError(e instanceof ApiError ? (ERRORS[e.code] ?? 'That did not work.') : 'Cannot reach the server.');
      return false;
    } finally {
      await client.invalidateQueries({ queryKey: ['calendar'] });
      setBusy(false);
    }
  };

  const ready =
    draft &&
    (draft.kind === 'icloud' ? draft.username.includes('@') && draft.password.length >= 8 : draft.label && draft.url);

  return (
    <section>
      <h2>Calendars</h2>
      <p className="error" role="alert">
        {error}
      </p>
      <ul className="rows">
        {accounts.data?.map((account) => (
          <li key={account.id}>
            <h3>{account.label}</h3>
            <small>
              {account.status === 'ok'
                ? `Updated ${when(account.lastOkAt)}`
                : `${account.lastError} Last updated ${when(account.lastOkAt)}.`}
            </small>
            {account.calendars.map((c) => {
              const who = members.find((m) => m.id === c.memberId);
              return (
                <div key={c.id} className="calendar-row">
                  <button
                    type="button"
                    aria-pressed={c.shown}
                    onClick={() => void run(() => api(`/calendars/${c.id}`, 'PATCH', { shown: !c.shown }))}
                  >
                    {c.shown ? 'Shown' : 'Hidden'}
                  </button>
                  <span className="calendar-name">{c.name}</span>
                  <button
                    type="button"
                    aria-expanded={pick === c.id}
                    onClick={() => setPick(pick === c.id ? undefined : c.id)}
                  >
                    <Who member={who} /> {who?.name ?? 'Everyone'}
                  </button>
                  {pick === c.id && (
                    <div className="choices" role="group" aria-label={`Who ${c.name} is for`}>
                      {[undefined, ...members].map((m) => (
                        <button
                          type="button"
                          key={m?.id ?? 'all'}
                          aria-pressed={c.memberId === (m?.id ?? null)}
                          onClick={() => {
                            setPick(undefined);
                            void run(() => api(`/calendars/${c.id}`, 'PATCH', { memberId: m?.id ?? null }));
                          }}
                        >
                          <Who member={m} /> {m?.name ?? 'Everyone'}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
            <div className="actions">
              {account.kind === 'icloud' && (
                <button type="button" onClick={() => setPassword({ id: account.id, value: '' })}>
                  New password
                </button>
              )}
              <button type="button" onClick={() => setRemove(account)}>
                Disconnect
              </button>
            </div>
            {password?.id === account.id && (
              <div className="editor">
                <label>
                  New app-specific password
                  <input
                    type="password"
                    autoComplete="off"
                    value={password.value}
                    onChange={(e) => setPassword({ ...password, value: e.target.value })}
                  />
                </label>
                <div className="actions">
                  <button type="button" onClick={() => setPassword(undefined)}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="primary"
                    disabled={busy || password.value.length < 8}
                    onClick={() =>
                      void run(() =>
                        api(`/calendar-accounts/${account.id}`, 'PATCH', { password: password.value }),
                      ).then((done) => done && setPassword(undefined))
                    }
                  >
                    Save
                  </button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>

      {draft ? (
        <div className="editor">
          {draft.kind === 'icloud' ? (
            <>
              <p>
                Make an app-specific password at account.apple.com, under Sign-In and Security. Your normal Apple
                password does not work here.
              </p>
              <label>
                Apple Account email
                <input
                  type="email"
                  autoComplete="off"
                  value={draft.username}
                  onChange={(e) => setDraft({ ...draft, username: e.target.value.trim() })}
                />
              </label>
              <label>
                App-specific password
                <input
                  type="password"
                  autoComplete="off"
                  value={draft.password}
                  onChange={(e) => setDraft({ ...draft, password: e.target.value })}
                />
              </label>
            </>
          ) : (
            <>
              <label>
                Name
                <input
                  type="text"
                  maxLength={60}
                  value={draft.label}
                  onChange={(e) => setDraft({ ...draft, label: e.target.value })}
                />
              </label>
              <label>
                Calendar link
                <input
                  type="url"
                  autoComplete="off"
                  value={draft.url}
                  onChange={(e) => setDraft({ ...draft, url: e.target.value })}
                />
              </label>
            </>
          )}
          <div className="actions">
            <button type="button" onClick={() => setDraft(undefined)}>
              Cancel
            </button>
            <button
              type="button"
              className="primary"
              disabled={busy || !ready}
              onClick={() =>
                void run(() => api('/calendar-accounts', 'POST', draft)).then((done) => done && setDraft(undefined))
              }
            >
              {busy ? 'Connecting…' : 'Connect'}
            </button>
          </div>
        </div>
      ) : (
        <div className="actions">
          <button type="button" onClick={() => setDraft({ kind: 'icloud', username: '', password: '' })}>
            Connect iCloud
          </button>
          <button type="button" onClick={() => setDraft({ kind: 'ics', label: '', url: '' })}>
            Add a calendar link
          </button>
        </div>
      )}

      <h3>Family Hub calendar on your phones</h3>
      <p>Events added here are published at a secret address. Anyone with the address sees them.</p>
      <div className="actions">
        <button
          type="button"
          onClick={() =>
            void run(async () => {
              const { path } = await api<{ path: string }>('/feed-tokens', 'POST');
              setAddress(`${location.origin}${path}`);
            })
          }
        >
          {feed.data?.active ? 'Make a new address' : 'Make an address'}
        </button>
        {feed.data?.active && (
          <button
            type="button"
            onClick={() => {
              setAddress('');
              void run(() => api('/feed-tokens', 'DELETE'));
            }}
          >
            Turn the address off
          </button>
        )}
      </div>
      {address && (
        <>
          <p>Copy this now. It is not shown again.</p>
          <p className="address">{address}</p>
        </>
      )}

      {remove && (
        <div className="overlay">
          <div className="dialog" role="alertdialog" aria-label="Confirm disconnect">
            <h2>Disconnect {remove.label}?</h2>
            <p>Its events leave this screen. Nothing changes in the calendar itself.</p>
            <div className="actions">
              <button type="button" onClick={() => setRemove(undefined)}>
                Keep
              </button>
              <button
                type="button"
                className="primary"
                onClick={() => {
                  setRemove(undefined);
                  void run(() => api(`/calendar-accounts/${remove.id}`, 'DELETE'));
                }}
              >
                Disconnect
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

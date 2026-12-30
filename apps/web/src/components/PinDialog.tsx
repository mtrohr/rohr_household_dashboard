import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, ApiError, queries } from '../api';
import { NumberPad } from './NumberPad';

export function PinDialog({ onDone, onClose }: { onDone(): void; onClose(): void }) {
  const client = useQueryClient();
  const { data: parents = [] } = useQuery(queries.parents);
  const [choice, setChoice] = useState<string>();
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const memberId = choice ?? parents[0]?.id;

  const submit = async () => {
    try {
      await api('/auth/pin', 'POST', { memberId, pin });
      await client.invalidateQueries(queries.session);
      onDone();
    } catch (e) {
      setPin('');
      if (e instanceof ApiError && e.lockedUntil) {
        const time = new Date(e.lockedUntil).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
        setError(`Too many tries. Try again at ${time}.`);
      } else if (e instanceof ApiError) setError('Wrong PIN.');
      else setError('Cannot reach the server.');
    }
  };

  return (
    <div className="overlay">
      <div className="dialog" role="dialog" aria-label="Parent PIN">
        <h2>Parent PIN</h2>
        <div className="choices">
          {parents.map((p) => (
            <button type="button" key={p.id} aria-pressed={p.id === memberId} onClick={() => setChoice(p.id)}>
              {p.name}
            </button>
          ))}
        </div>
        <NumberPad label="PIN" value={pin} length={8} secret onChange={setPin} />
        <p className="error" role="alert">
          {error}
        </p>
        <div className="actions">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="primary"
            disabled={pin.length < 4 || !memberId}
            onClick={() => void submit()}
          >
            Unlock
          </button>
        </div>
      </div>
    </div>
  );
}

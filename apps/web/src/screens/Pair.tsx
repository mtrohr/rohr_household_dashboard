import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, ApiError } from '../api';
import { NumberPad } from '../components/NumberPad';
import { isKiosk } from '../hooks';

const MESSAGES: Record<string, string> = {
  bad_code: 'That code is wrong or expired.',
  too_many_attempts: 'Too many tries. Wait 10 minutes, then make a new code.',
};

export function Pair() {
  const client = useQueryClient();
  const [code, setCode] = useState('');
  const [name, setName] = useState(isKiosk() ? 'Kitchen wall' : 'My phone');
  const [error, setError] = useState('');

  const pair = async () => {
    try {
      await api('/pair', 'POST', { code, name });
      await client.invalidateQueries();
    } catch (e) {
      setCode('');
      setError(e instanceof ApiError ? (MESSAGES[e.code] ?? 'Pairing failed.') : 'Cannot reach the server.');
    }
  };

  return (
    <main className="page narrow">
      <h1>Pair this screen</h1>
      <p>On a paired device, open Settings and make a pairing code.</p>
      <label>
        Name for this screen
        <input type="text" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <NumberPad label="Pairing code" value={code} length={6} onChange={setCode} />
      <p className="error" role="alert">
        {error}
      </p>
      <button
        type="button"
        className="primary"
        disabled={code.length !== 6 || !name.trim()}
        onClick={() => void pair()}
      >
        Pair
      </button>
    </main>
  );
}

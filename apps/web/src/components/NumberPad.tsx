import { Delete } from 'lucide-react';
import { useEffect } from 'react';

interface Props {
  label: string;
  value: string;
  length: number;
  secret?: boolean;
  onChange(value: string): void;
}

export function NumberPad({ label, value, length, secret = false, onChange }: Props) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if (/^\d$/.test(e.key) && value.length < length) onChange(value + e.key);
      if (e.key === 'Backspace') onChange(value.slice(0, -1));
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [value, length, onChange]);

  return (
    <div className="pad">
      <output aria-label={label}>{(secret ? '•'.repeat(value.length) : value) || ' '}</output>
      <div className="pad-keys">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0'].map((digit, i) =>
          digit ? (
            <button type="button" key={digit} onClick={() => value.length < length && onChange(value + digit)}>
              {digit}
            </button>
          ) : (
            <span key={i} />
          ),
        )}
        <button type="button" aria-label="Delete" onClick={() => onChange(value.slice(0, -1))}>
          <Delete />
        </button>
      </div>
    </div>
  );
}

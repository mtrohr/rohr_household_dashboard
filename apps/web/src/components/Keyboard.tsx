import { backspace, type Edit, insertText } from '@hub/shared';
import { ArrowBigUp, Delete } from 'lucide-react';
import { useEffect, useState } from 'react';

type Field = HTMLInputElement | HTMLTextAreaElement;

const LETTERS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
const SYMBOLS = ['1234567890', '-/:;()$&@', ".,?!'#+="];

const isTextField = (el: EventTarget | null): el is Field =>
  el instanceof HTMLTextAreaElement ||
  (el instanceof HTMLInputElement && ['text', 'search', 'url', 'email', 'password', ''].includes(el.type));

/** Writes through the native setter so React sees an ordinary input event. */
function apply(field: Field, edit: Edit) {
  const proto = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
  Object.getOwnPropertyDescriptor(proto.prototype, 'value')!.set!.call(field, edit.value);
  field.setSelectionRange(edit.caret, edit.caret);
  field.dispatchEvent(new Event('input', { bubbles: true }));
}

/** Wall keyboard. Kiosk Linux keyboards are unreliable, so the app brings its own. */
export function Keyboard() {
  const [field, setField] = useState<Field | null>(null);
  const [shift, setShift] = useState(false);
  const [symbols, setSymbols] = useState(false);

  useEffect(() => {
    const focus = (e: FocusEvent) => {
      if (!isTextField(e.target)) return;
      e.target.inputMode = 'none';
      setField(e.target);
      setShift(e.target.value === '' && e.target.type === 'text');
      setSymbols('digits' in e.target.dataset);
    };
    const blur = () => window.setTimeout(() => !isTextField(document.activeElement) && setField(null));
    document.addEventListener('focusin', focus);
    document.addEventListener('focusout', blur);
    return () => {
      document.removeEventListener('focusin', focus);
      document.removeEventListener('focusout', blur);
    };
  }, []);

  useEffect(() => {
    document.body.classList.toggle('typing', field !== null);
    field?.scrollIntoView({ block: 'center' });
    return () => document.body.classList.remove('typing');
  }, [field]);

  if (!field) return null;

  const type = (text: string) => {
    apply(field, insertText(field.value, field.selectionStart ?? 0, field.selectionEnd ?? 0, text, field.maxLength));
    setShift(false);
  };
  const rows = symbols ? SYMBOLS : LETTERS;

  return (
    // Keeping the default off pointerdown stops the keys from stealing focus.
    <div className="keyboard" role="group" aria-label="Keyboard" onPointerDown={(e) => e.preventDefault()}>
      {rows.map((row, i) => (
        <div className="keys" key={row}>
          {i === 2 && !symbols && (
            <button
              type="button"
              className="key wide"
              aria-pressed={shift}
              aria-label="Shift"
              onClick={() => setShift(!shift)}
            >
              <ArrowBigUp />
            </button>
          )}
          {[...row].map((char) => (
            <button type="button" className="key" key={char} onClick={() => type(shift ? char.toUpperCase() : char)}>
              {shift ? char.toUpperCase() : char}
            </button>
          ))}
          {i === 2 && (
            <button
              type="button"
              className="key wide"
              aria-label="Delete"
              onClick={() => apply(field, backspace(field.value, field.selectionStart ?? 0, field.selectionEnd ?? 0))}
            >
              <Delete />
            </button>
          )}
        </div>
      ))}
      <div className="keys">
        <button type="button" className="key wide" onClick={() => setSymbols(!symbols)}>
          {symbols ? 'ABC' : '123'}
        </button>
        <button type="button" className="key space" onClick={() => type(' ')}>
          Space
        </button>
        <button type="button" className="key wide" onClick={() => field.blur()}>
          Done
        </button>
      </div>
    </div>
  );
}

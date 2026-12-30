import { MEMBER_COLORS, type Role } from '@hub/shared';
import { Check } from 'lucide-react';

export interface MemberDraft {
  name: string;
  color: (typeof MEMBER_COLORS)[number];
  role: Role;
  pin: string;
  photo: File | null;
}

export const newDraft = (index: number, role: Role): MemberDraft => ({
  name: '',
  color: MEMBER_COLORS[index % MEMBER_COLORS.length]!,
  role,
  pin: '',
  photo: null,
});

export const initialOf = (name: string) => [...name.trim()][0]?.toUpperCase() ?? '?';

const COLOR_NAMES = ['Rust', 'Green', 'Blue', 'Berry', 'Ochre', 'Charcoal', 'Teal', 'Red'];

interface Props {
  draft: MemberDraft;
  /** An existing parent keeps their PIN when the field stays empty. */
  pinOptional?: boolean;
  onChange(draft: MemberDraft): void;
}

export function MemberFields({ draft, pinOptional = false, onChange }: Props) {
  const set = (patch: Partial<MemberDraft>) => onChange({ ...draft, ...patch });
  return (
    <div className="member-fields">
      <label>
        Name
        <input type="text" maxLength={40} value={draft.name} onChange={(e) => set({ name: e.target.value })} />
      </label>
      <fieldset>
        <legend>Role</legend>
        <div className="choices">
          {(['parent', 'kid'] as const).map((role) => (
            <button type="button" key={role} aria-pressed={draft.role === role} onClick={() => set({ role })}>
              {role === 'parent' ? 'Parent' : 'Kid'}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Color</legend>
        <div className="choices">
          {MEMBER_COLORS.map((color, i) => (
            <button
              type="button"
              key={color}
              className="swatch"
              style={{ background: color }}
              aria-label={COLOR_NAMES[i]}
              aria-pressed={draft.color === color}
              onClick={() => set({ color })}
            >
              {draft.color === color && <Check />}
            </button>
          ))}
        </div>
      </fieldset>
      {draft.role === 'parent' && (
        <label>
          {pinOptional ? 'New PIN (leave empty to keep)' : 'PIN, 4 to 8 digits'}
          <input
            type="password"
            inputMode="numeric"
            data-digits
            autoComplete="new-password"
            maxLength={8}
            value={draft.pin}
            onChange={(e) => set({ pin: e.target.value.replace(/\D/g, '') })}
          />
        </label>
      )}
      <label>
        Photo (optional)
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => set({ photo: e.target.files?.[0] ?? null })}
        />
      </label>
    </div>
  );
}

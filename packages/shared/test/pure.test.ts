import { describe, expect, it } from 'vitest';
import { addDays, backspace, dateIn, insertText, weekOf } from '../src';

describe('dates', () => {
  it('keeps seven distinct days across both daylight saving changes', () => {
    expect(weekOf('2027-03-14')).toEqual(['14', '15', '16', '17', '18', '19', '20'].map((d) => `2027-03-${d}`));
    expect(weekOf('2027-11-10')[0]).toBe('2027-11-07');
    expect(addDays('2027-11-06', 2)).toBe('2027-11-08');
  });

  it('reads today in the home time zone', () => {
    expect(dateIn('America/Chicago', new Date('2027-01-01T05:59:00Z'))).toBe('2026-12-31');
    expect(dateIn('America/Chicago', new Date('2027-01-01T06:00:00Z'))).toBe('2027-01-01');
  });
});

describe('keyboard edits', () => {
  it('inserts at the caret, replaces a selection and respects the length limit', () => {
    expect(insertText('Sm', 1, 1, 'a')).toEqual({ value: 'Sam', caret: 2 });
    expect(insertText('Sam', 0, 3, 'Jo')).toEqual({ value: 'Jo', caret: 2 });
    expect(insertText('ab', 2, 2, 'c', 2)).toEqual({ value: 'ab', caret: 2 });
  });

  it('deletes backwards', () => {
    expect(backspace('Sam', 3, 3)).toEqual({ value: 'Sa', caret: 2 });
    expect(backspace('Sam', 0, 0)).toEqual({ value: 'Sam', caret: 0 });
    expect(backspace('Sam', 0, 2)).toEqual({ value: 'm', caret: 0 });
  });
});

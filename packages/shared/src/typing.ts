/** Text edits for the on-screen keyboard. `start` and `end` are the selection. */
export interface Edit {
  value: string;
  caret: number;
}

export function insertText(value: string, start: number, end: number, text: string, maxLength = -1): Edit {
  const room = maxLength < 0 ? text.length : Math.max(0, maxLength - (value.length - (end - start)));
  const added = text.slice(0, room);
  return { value: value.slice(0, start) + added + value.slice(end), caret: start + added.length };
}

export function backspace(value: string, start: number, end: number): Edit {
  const from = start === end ? Math.max(0, start - 1) : start;
  return { value: value.slice(0, from) + value.slice(end), caret: from };
}

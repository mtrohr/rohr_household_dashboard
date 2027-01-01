/** Wall clock times (`YYYY-MM-DDTHH:mm:ss`) and the instants they name in a time zone. */

const formats = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string) {
  let format = formats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formats.set(timeZone, format);
  }
  return format;
}

export function isTimeZone(timeZone: string): boolean {
  try {
    formatter(timeZone);
    return true;
  } catch {
    return false;
  }
}

/** The wall clock an instant shows in `timeZone`. */
export function wallIn(timeZone: string, instant: number): string {
  const p = Object.fromEntries(
    formatter(timeZone)
      .formatToParts(instant)
      .map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}`;
}

/** Minutes east of UTC at an instant. */
export function offsetAt(timeZone: string, instant: number): number {
  return Math.round((Date.parse(`${wallIn(timeZone, instant)}Z`) - instant) / 60_000);
}

/**
 * The instant for a wall clock time. A time that happens twice takes the first one.
 * A time skipped by daylight saving moves forward by the gap, as RFC 5545 reads it.
 */
export function zonedToUtc(wall: string, timeZone: string): number {
  const asUtc = Date.parse(`${wall}Z`);
  const before = offsetAt(timeZone, asUtc - 86_400_000);
  const after = offsetAt(timeZone, asUtc + 86_400_000);
  const matches = [before, after]
    .map((offset) => asUtc - offset * 60_000)
    .filter((instant) => Date.parse(`${wallIn(timeZone, instant)}Z`) === asUtc);
  return matches.length ? Math.min(...matches) : asUtc - before * 60_000;
}

import { daysOf, hubEventSchema, zonedToUtc } from '@hub/shared';
import { describe, expect, it } from 'vitest';
import { buildCalendar, expand } from '../src/calendar/expand.js';

const HOME = 'America/Chicago';
const window = { from: new Date('2027-01-01T00:00:00Z'), to: new Date('2027-12-31T00:00:00Z') };
const ics = (...events: string[]) => ['BEGIN:VCALENDAR', 'VERSION:2.0', ...events, 'END:VCALENDAR'].join('\r\n');
const vevent = (...lines: string[]) => ['BEGIN:VEVENT', ...lines, 'END:VEVENT'].join('\r\n');
const run = (text: string, home = HOME) => expand(text, window, home).sort((a, b) => a.start.localeCompare(b.start));

describe('recurring events across daylight saving', () => {
  it('keeps the wall clock time when clocks move in March and November', () => {
    const weekly = ics(
      vevent(
        'UID:a',
        'SUMMARY:Piano',
        'DTSTART;TZID=America/Chicago:20270308T161500',
        'DTEND;TZID=America/Chicago:20270308T170000',
        'RRULE:FREQ=WEEKLY;COUNT=2',
      ),
    );
    // March 8 is UTC-6. March 15 is UTC-5, after the change on March 14.
    expect(run(weekly).map((o) => o.start)).toEqual(['2027-03-08T22:15:00.000Z', '2027-03-15T21:15:00.000Z']);
    const autumn = weekly.replaceAll('20270308', '20271101').replace('COUNT=2', 'COUNT=2');
    expect(run(autumn).map((o) => o.start)).toEqual(['2027-11-01T21:15:00.000Z', '2027-11-08T22:15:00.000Z']);
  });

  it('handles a time that daylight saving skips or repeats', () => {
    expect(new Date(zonedToUtc('2027-03-14T02:30:00', HOME)).toISOString()).toBe('2027-03-14T08:30:00.000Z');
    expect(new Date(zonedToUtc('2027-11-07T01:30:00', HOME)).toISOString()).toBe('2027-11-07T06:30:00.000Z');
  });

  it('drops excluded days, moves changed ones and removes cancelled ones', () => {
    const series = ics(
      vevent(
        'UID:s',
        'SUMMARY:Scouts',
        'DTSTART;TZID=America/Chicago:20270310T180000',
        'DTEND;TZID=America/Chicago:20270310T190000',
        'RRULE:FREQ=WEEKLY;UNTIL=20270408T000000Z',
        'EXDATE;TZID=America/Chicago:20270317T180000',
      ),
      vevent(
        'UID:s',
        'SUMMARY:Scouts, moved to Thursday',
        'RECURRENCE-ID;TZID=America/Chicago:20270324T180000',
        'DTSTART;TZID=America/Chicago:20270325T170000',
        'DTEND;TZID=America/Chicago:20270325T180000',
      ),
      vevent(
        'UID:s',
        'STATUS:CANCELLED',
        'RECURRENCE-ID;TZID=America/Chicago:20270331T180000',
        'DTSTART;TZID=America/Chicago:20270331T180000',
        'DTEND;TZID=America/Chicago:20270331T190000',
      ),
    );
    expect(run(series).map((o) => [o.start, o.title])).toEqual([
      ['2027-03-11T00:00:00.000Z', 'Scouts'],
      ['2027-03-25T22:00:00.000Z', 'Scouts, moved to Thursday'],
      // The last one is April 7. UNTIL is 7 p.m. that day in Chicago.
      ['2027-04-07T23:00:00.000Z', 'Scouts'],
    ]);
  });

  it('expands an event from another zone in its own zone', () => {
    const london = ics(
      vevent(
        'UID:l',
        'SUMMARY:Call',
        'DTSTART;TZID=Europe/London:20270320T150000',
        'DTEND;TZID=Europe/London:20270320T160000',
        'RRULE:FREQ=WEEKLY;COUNT=2',
      ),
    );
    // London changes on March 28, Chicago on March 14.
    expect(run(london).map((o) => o.start)).toEqual(['2027-03-20T15:00:00.000Z', '2027-03-27T15:00:00.000Z']);
  });

  it('reads a zone that only the file defines', () => {
    const outlook = ics(
      [
        'BEGIN:VTIMEZONE',
        'TZID:Central Standard Time',
        'BEGIN:STANDARD',
        'DTSTART:20070101T000000',
        'TZOFFSETFROM:-0600',
        'TZOFFSETTO:-0600',
        'END:STANDARD',
        'END:VTIMEZONE',
      ].join('\r\n'),
      vevent('UID:o', 'SUMMARY:Meet', 'DTSTART;TZID=Central Standard Time:20270110T090000', 'DURATION:PT30M'),
    );
    expect(run(outlook)[0]).toMatchObject({ start: '2027-01-10T15:00:00.000Z', end: '2027-01-10T15:30:00.000Z' });
  });
});

describe('all-day events', () => {
  const noSchool = ics(
    vevent('UID:d', 'SUMMARY:No school', 'DTSTART;VALUE=DATE:20270315', 'DTEND;VALUE=DATE:20270317'),
  );

  it('never shift, whatever the household zone', () => {
    for (const zone of ['Pacific/Kiritimati', 'Pacific/Pago_Pago', HOME, 'UTC']) {
      const [event] = run(noSchool, zone);
      expect(event, zone).toMatchObject({ start: '2027-03-15', end: '2027-03-17', allDay: true });
      expect(daysOf(event!, zone), zone).toEqual(['2027-03-15', '2027-03-16']);
    }
  });

  it('repeat by date across the clock change', () => {
    const daily = ics(vevent('UID:r', 'SUMMARY:Break', 'DTSTART;VALUE=DATE:20270313', 'RRULE:FREQ=DAILY;COUNT=3'));
    expect(run(daily).map((o) => o.start)).toEqual(['2027-03-13', '2027-03-14', '2027-03-15']);
  });

  it('spread a late timed event over the days it touches', () => {
    const late = { start: '2027-01-12T04:00:00.000Z', end: '2027-01-12T06:00:00.000Z', allDay: false };
    expect(daysOf(late, HOME)).toEqual(['2027-01-11']);
  });
});

describe('Family Hub events as iCalendar', () => {
  const input = hubEventSchema.parse({
    title: 'Trash; recycling, too',
    memberId: null,
    allDay: false,
    startDate: '2027-03-09',
    endDate: '2027-03-09',
    startTime: '07:00',
    endTime: '07:15',
    repeat: 'weekly',
    until: '2027-03-23',
    notes: 'Blue bin.\nGreen bin. '.repeat(8),
  });
  const text = buildCalendar(
    [
      {
        id: 'x',
        input,
        timeZone: HOME,
        exdates: ['2027-03-16T07:00:00'],
        sequence: 2,
        updatedAt: '2027-01-01T00:00:00.000Z',
      },
    ],
    'Family Hub',
  );

  it('reads back with the same times and without the removed day', () => {
    expect(run(text).map((o) => o.start)).toEqual(['2027-03-09T13:00:00.000Z', '2027-03-23T12:00:00.000Z']);
    expect(run(text)[0]!.title).toBe('Trash; recycling, too');
  });

  it('keeps lines within 75 bytes and defines its zone with both offsets', () => {
    for (const line of text.split('\r\n')) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
    expect(text).toContain('TZID:America/Chicago');
    expect(text).toContain('DTSTART:20270314T020000\r\nTZOFFSETFROM:-0600\r\nTZOFFSETTO:-0500');
  });

  it('agrees with a reader that only has the file to go on', () => {
    const renamed = text.replaceAll('America/Chicago', 'Home Time');
    expect(run(renamed, 'UTC').map((o) => o.start)).toEqual(['2027-03-09T13:00:00.000Z', '2027-03-23T12:00:00.000Z']);
  });
});

import type { CalendarAccount, CalendarResponse } from '@hub/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { icloudClient, readOnlyFetch } from '../src/calendar/caldav.js';
import { isPrivateAddress, safeGet, type TextResponse } from '../src/calendar/net.js';
import { fakeIcloud } from './fake-icloud.js';
import { client, setUp, testServer } from './helpers.js';

let server: Awaited<ReturnType<typeof testServer>>;
let icloud: ReturnType<typeof fakeIcloud>;
let feed: TextResponse;

const ICS = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'BEGIN:VEVENT',
  'UID:g1',
  'SUMMARY:Game at Northridge',
  'DTSTART:20270116T010000Z',
  'DTEND:20270116T030000Z',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2027-01-12T12:00:00Z'));
  icloud = fakeIcloud();
  icloud.put('dentist', 'e1', 'Dentist', '20270112');
  icloud.put('scouts', 'e2', 'Scouts', '20270113');
  feed = { status: 200, headers: { etag: '"v1"' }, body: ICS };
  server = await testServer({
    caldav: (user, password) => icloudClient(user, password, icloud.fetch),
    get: async () => feed,
  });
});
afterEach(async () => {
  vi.useRealTimers();
  await server.close();
});

async function connect() {
  const home = await setUp(server);
  await home.unlock();
  const add = await home.wall.call('POST', '/api/calendar-accounts', {
    kind: 'icloud',
    username: 'family@example.com',
    password: icloud.state.password,
  });
  expect(add.statusCode).toBe(201);
  const accounts = async () => (await home.wall.call('GET', '/api/calendar-accounts')).json() as CalendarAccount[];
  const [calendar] = (await accounts())[0]!.calendars;
  const show = async () => {
    await home.wall.call('PATCH', `/api/calendars/${calendar!.id}`, { shown: true, memberId: home.kid.id });
    await server.calendarSync.run();
  };
  const week = async () =>
    (await home.wall.call('GET', '/api/calendar?from=2027-01-10&to=2027-01-17')).json() as CalendarResponse;
  const titles = async () => (await week()).events.map((e) => e.title);
  return { ...home, accounts, calendar: calendar!, show, week, titles };
}

describe('iCloud calendars', () => {
  it('lists event calendars, hidden until a parent picks them', async () => {
    const { accounts, titles } = await connect();
    expect((await accounts())[0]!.calendars).toMatchObject([{ name: 'Home', shown: false }]);
    expect(await titles()).toEqual([]);
  });

  it('shows events with their person and source, and follows changes and removals', async () => {
    const { show, week, titles, kid } = await connect();
    await show();
    expect((await week()).events[0]).toMatchObject({
      title: 'Dentist',
      start: '2027-01-12T15:00:00.000Z',
      memberId: kid.id,
      source: 'Home',
    });
    expect((await week()).events[0]!.hub).toBeUndefined();

    icloud.put('dentist', 'e3', 'Dentist at 9', '20270112');
    icloud.state.events.delete('/123/calendars/home/scouts.ics');
    await server.calendarSync.run();
    expect(await titles()).toEqual(['Dentist at 9']);
  });

  it('skips a calendar whose CTag has not changed', async () => {
    const { show } = await connect();
    await show();
    icloud.state.requests.length = 0;
    await server.calendarSync.run();
    expect(icloud.state.requests.filter((r) => r.method === 'REPORT')).toEqual([]);
  });

  it('keeps the last good data when a request fails, and says so', async () => {
    const { show, titles, week } = await connect();
    await show();
    vi.setSystemTime(new Date('2027-01-12T13:00:00Z'));
    icloud.put('dentist', 'e9', 'Changed', '20270112');
    icloud.state.events.delete('/123/calendars/home/scouts.ics');
    icloud.state.breakFetch = true;
    await server.calendarSync.run();
    expect(await titles()).toEqual(['Dentist', 'Scouts']);
    expect((await week()).sources[0]).toMatchObject({ status: 'error', lastOkAt: '2027-01-12T12:00:00.000Z' });
  });

  it('reports a password that stopped working, stops trying, and recovers with a new one', async () => {
    const { show, titles, week, accounts, wall } = await connect();
    await show();
    icloud.state.password = 'zzzz-zzzz-zzzz-zzzz';
    await server.calendarSync.run();
    expect((await week()).sources[0]!.status).toBe('auth_failed');
    expect(await titles()).toEqual(['Dentist', 'Scouts']);
    icloud.state.requests.length = 0;
    await server.calendarSync.run();
    expect(icloud.state.requests).toEqual([]);

    const [account] = await accounts();
    const fixed = await wall.call('PATCH', `/api/calendar-accounts/${account!.id}`, {
      password: icloud.state.password,
    });
    expect(fixed.statusCode).toBe(200);
    expect((await week()).sources[0]!.status).toBe('ok');
  });

  it('refuses a wrong password without saving the account', async () => {
    const { wall, unlock } = await setUp(server);
    await unlock();
    const add = await wall.call('POST', '/api/calendar-accounts', {
      kind: 'icloud',
      username: 'family@example.com',
      password: 'wrong-wrong-wrong',
    });
    expect(add.json()).toEqual({ error: 'password_refused' });
    expect((await wall.call('GET', '/api/calendar-accounts')).json()).toEqual([]);
  });

  it('never sends the password back or stores it in the clear', async () => {
    const { wall } = await connect();
    const listed = (await wall.call('GET', '/api/calendar-accounts')).body;
    expect(listed).not.toContain(icloud.state.password);
    const stored = JSON.stringify(server.context.sqlite.prepare('select * from secrets').all());
    expect(stored).not.toContain(icloud.state.password);
  });

  it('only reads: write methods and other hosts are refused before any request', async () => {
    const sent = vi.fn();
    const guarded = readOnlyFetch(sent);
    for (const method of ['PUT', 'DELETE', 'POST', 'PATCH', 'MKCALENDAR', 'PROPPATCH', 'MOVE']) {
      await expect(guarded('https://caldav.icloud.com/x', { method })).rejects.toThrow('read only');
    }
    await expect(guarded('https://example.com/', { method: 'PROPFIND' })).rejects.toThrow('Apple password');
    await expect(guarded('http://caldav.icloud.com/', { method: 'PROPFIND' })).rejects.toThrow('Apple password');
    expect(sent).not.toHaveBeenCalled();
  });
});

describe('calendar links', () => {
  const add = async () => {
    const home = await setUp(server);
    await home.unlock();
    const response = await home.wall.call('POST', '/api/calendar-accounts', {
      kind: 'ics',
      label: 'Basketball',
      url: 'webcal://example.com/team.ics',
    });
    const week = async () =>
      (await home.wall.call('GET', '/api/calendar?from=2027-01-10&to=2027-01-17')).json() as CalendarResponse;
    return { ...home, response, week };
  };

  it('show at once, and keep old events when the link breaks', async () => {
    const { response, week } = await add();
    expect(response.statusCode).toBe(201);
    expect((await week()).events).toMatchObject([{ title: 'Game at Northridge', source: 'Basketball' }]);
    feed = { status: 200, headers: {}, body: '<html>Sign in</html>' };
    await server.calendarSync.run();
    expect((await week()).events).toHaveLength(1);
    expect((await week()).sources[0]!.status).toBe('error');
  });

  it('are not saved when they do not return a calendar', async () => {
    feed = { status: 404, headers: {}, body: '' };
    const { response, week } = await add();
    expect(response.json()).toEqual({ error: 'calendar_unreachable' });
    expect((await week()).events).toEqual([]);
  });

  it('cannot reach this machine or the home network', async () => {
    for (const address of ['127.0.0.1', '10.1.2.3', '192.168.1.10', '172.20.0.1', '169.254.169.254', '100.64.1.1']) {
      expect(isPrivateAddress(address), address).toBe(true);
    }
    for (const address of ['::1', 'fd00::1', 'fe80::1', '::ffff:192.168.1.1']) {
      expect(isPrivateAddress(address), address).toBe(true);
    }
    expect(isPrivateAddress('17.253.144.10')).toBe(false);
    await expect(safeGet('http://127.0.0.1:9/')).rejects.toThrow('not allowed');
    await expect(safeGet('http://localhost:9/')).rejects.toThrow('not allowed');
    await expect(safeGet('http://[::1]:9/')).rejects.toThrow('not allowed');
    await expect(safeGet('file:///etc/passwd')).rejects.toThrow('http');
  });
});

describe('Family Hub events and the feed', () => {
  const event = {
    title: 'Furnace inspection',
    memberId: null,
    allDay: false,
    startDate: '2027-01-12',
    endDate: '2027-01-12',
    startTime: '08:00',
    endTime: '09:00',
    repeat: 'weekly',
  };

  it('add, change, remove one day, undo, remove all and undo', async () => {
    const { wall } = await setUp(server);
    const id = (await wall.call('POST', '/api/hub-events', event)).json().id as string;
    const month = async () =>
      (await wall.call('GET', '/api/calendar?from=2027-01-10&to=2027-02-01')).json() as CalendarResponse;
    const days = async () => (await month()).events.map((e) => e.start.slice(0, 10));
    expect(await days()).toEqual(['2027-01-12', '2027-01-19', '2027-01-26']);

    const second = (await month()).events[1]!.hub!.occurrence;
    await wall.call('DELETE', `/api/hub-events/${id}?occurrence=${second}`);
    expect(await days()).toEqual(['2027-01-12', '2027-01-26']);
    await wall.call('POST', `/api/hub-events/${id}/restore?occurrence=${second}`);
    expect(await days()).toHaveLength(3);

    await wall.call('PUT', `/api/hub-events/${id}`, { ...event, title: 'Furnace' });
    expect((await month()).events[0]!.title).toBe('Furnace');
    await wall.call('DELETE', `/api/hub-events/${id}`);
    expect(await days()).toEqual([]);
    await wall.call('POST', `/api/hub-events/${id}/restore`);
    expect(await days()).toHaveLength(3);
  });

  it('serve the feed only at the current secret address', async () => {
    const { wall, unlock } = await setUp(server);
    await wall.call('POST', '/api/hub-events', event);
    await unlock();
    const first = (await wall.call('POST', '/api/feed-tokens')).json().path as string;
    const stranger = client(server);
    const feedResponse = await stranger.call('GET', first);
    expect(feedResponse.headers['content-type']).toContain('text/calendar');
    expect(feedResponse.body).toContain('SUMMARY:Furnace inspection');

    const second = (await wall.call('POST', '/api/feed-tokens')).json().path as string;
    expect((await stranger.call('GET', first)).statusCode).toBe(404);
    expect((await stranger.call('GET', second)).statusCode).toBe(200);
    await wall.call('DELETE', '/api/feed-tokens');
    expect((await stranger.call('GET', second)).statusCode).toBe(404);
  });

  it('refuse bad input', async () => {
    const { wall } = await setUp(server);
    const bad = { ...event, endTime: '07:00' };
    expect((await wall.call('POST', '/api/hub-events', bad)).statusCode).toBe(400);
    expect((await client(server).call('POST', '/api/hub-events', event)).statusCode).toBe(401);
  });
});

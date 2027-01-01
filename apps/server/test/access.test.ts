import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { client, household, setUp, testServer } from './helpers.js';

let server: Awaited<ReturnType<typeof testServer>>;
beforeEach(async () => {
  server = await testServer();
});
afterEach(async () => {
  vi.useRealTimers();
  await server.close();
});

/** Every route a parent PIN protects. Add new ones here. */
const PARENT_ROUTES = [
  ['POST', '/api/members'],
  ['PATCH', '/api/members/:id'],
  ['DELETE', '/api/members/:id'],
  ['PUT', '/api/members/:id/photo'],
  ['PATCH', '/api/settings'],
  ['POST', '/api/pair/codes'],
  ['GET', '/api/devices'],
  ['DELETE', '/api/devices/:id'],
  ['GET', '/api/calendar-accounts'],
  ['POST', '/api/calendar-accounts'],
  ['PATCH', '/api/calendar-accounts/:id'],
  ['DELETE', '/api/calendar-accounts/:id'],
  ['PATCH', '/api/calendars/:id'],
  ['GET', '/api/feed-tokens'],
  ['POST', '/api/feed-tokens'],
  ['DELETE', '/api/feed-tokens'],
] as const;

describe('parent-only routes', () => {
  it('reject an unpaired client and a paired client without a PIN session', async () => {
    const { wall, kid } = await setUp(server);
    const stranger = client(server);
    for (const [method, path] of PARENT_ROUTES) {
      const url = path.replace(':id', kid.id);
      expect((await stranger.call(method, url, {})).json(), `${method} ${path}`).toEqual({ error: 'not_paired' });
      expect((await wall.call(method, url, {})).json(), `${method} ${path}`).toEqual({ error: 'pin_required' });
    }
  });

  it('reject a made-up PIN session cookie', async () => {
    const { wall } = await setUp(server);
    wall.jar.set('hub_parent', 'forged');
    expect((await wall.call('GET', '/api/devices')).statusCode).toBe(401);
  });

  it('allow a parent with a PIN session and end it on lock', async () => {
    const { wall, unlock } = await setUp(server);
    await unlock();
    expect((await wall.call('GET', '/api/devices')).statusCode).toBe(200);
    const token = wall.jar.get('hub_parent')!;
    await wall.call('POST', '/api/auth/lock');
    wall.jar.set('hub_parent', token);
    expect((await wall.call('GET', '/api/devices')).statusCode).toBe(401);
  });

  it('expire the wall PIN session after 5 idle minutes and slide it while in use', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-01-12T12:00:00Z'));
    const { wall, unlock } = await setUp(server);
    await unlock();
    const at = (time: string) => vi.setSystemTime(new Date(`2027-01-12T${time}Z`));
    at('12:04:00');
    expect((await wall.call('GET', '/api/devices')).statusCode).toBe(200);
    at('12:08:00');
    expect((await wall.call('GET', '/api/devices')).statusCode).toBe(200);
    at('12:13:01');
    expect((await wall.call('GET', '/api/devices')).statusCode).toBe(401);
  });

  it('do not let a PIN session move to another device', async () => {
    const { wall, unlock } = await setUp(server);
    await unlock();
    const code = (await wall.call('POST', '/api/pair/codes', { kind: 'phone' })).json().code as string;
    const phone = client(server);
    await phone.call('POST', '/api/pair', { code, name: 'Phone' });
    phone.jar.set('hub_parent', wall.jar.get('hub_parent')!);
    expect((await phone.call('GET', '/api/devices')).statusCode).toBe(401);
  });

  it('require the custom header on writes', async () => {
    const { wall, unlock } = await setUp(server);
    await unlock();
    const response = await wall.call('PATCH', '/api/settings', { uiScale: 1.2 }, { 'x-family-hub': '' });
    expect(response.statusCode).toBe(403);
  });
});

describe('PIN attempts', () => {
  it('lock after 5 misses, refuse the right PIN while locked, then recover', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-01-12T12:00:00Z'));
    const { wall, parent } = await setUp(server);
    const attempt = (pin: string) => wall.call('POST', '/api/auth/pin', { memberId: parent.id, pin });
    for (let i = 0; i < 4; i++) expect((await attempt('0000')).statusCode).toBe(401);
    expect((await attempt('0000')).statusCode).toBe(429);
    expect((await attempt('1234')).statusCode).toBe(429);
    vi.setSystemTime(new Date('2027-01-12T12:01:01Z'));
    expect((await attempt('1234')).statusCode).toBe(200);
  });

  it('refuse a PIN for a kid', async () => {
    const { wall, kid } = await setUp(server);
    expect((await wall.call('POST', '/api/auth/pin', { memberId: kid.id, pin: '1234' })).statusCode).toBe(401);
  });
});

describe('setup and pairing', () => {
  it('runs setup once', async () => {
    await setUp(server);
    expect((await client(server).call('POST', '/api/setup', household)).statusCode).toBe(409);
  });

  it('needs a parent with a PIN', async () => {
    const response = await client(server).call('POST', '/api/setup', {
      ...household,
      members: [household.members[1]],
    });
    expect(response.statusCode).toBe(400);
  });

  it('uses a pairing code once and lets a parent revoke the device', async () => {
    const { wall, unlock } = await setUp(server);
    await unlock();
    const code = (await wall.call('POST', '/api/pair/codes', { kind: 'phone' })).json().code as string;
    const phone = client(server);
    expect((await phone.call('POST', '/api/pair', { code, name: 'Phone' })).statusCode).toBe(200);
    expect((await client(server).call('POST', '/api/pair', { code, name: 'Second' })).statusCode).toBe(400);
    const list = (await wall.call('GET', '/api/devices')).json() as { id: string; kind: string }[];
    await wall.call('DELETE', `/api/devices/${list.find((d) => d.kind === 'phone')!.id}`);
    expect((await phone.call('GET', '/api/members')).statusCode).toBe(401);
  });

  it('expires pairing codes after 10 minutes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-01-12T12:00:00Z'));
    const { wall, unlock } = await setUp(server);
    await unlock();
    const code = (await wall.call('POST', '/api/pair/codes', { kind: 'phone' })).json().code as string;
    vi.setSystemTime(new Date('2027-01-12T12:10:01Z'));
    expect((await client(server).call('POST', '/api/pair', { code, name: 'Late' })).statusCode).toBe(400);
  });

  it('stops code guessing', async () => {
    const { wall, unlock } = await setUp(server);
    await unlock();
    const code = (await wall.call('POST', '/api/pair/codes', { kind: 'phone' })).json().code as string;
    const wrong = code === '000000' ? '000001' : '000000';
    const guesser = client(server);
    for (let i = 0; i < 10; i++) await guesser.call('POST', '/api/pair', { code: wrong, name: 'x' });
    expect((await guesser.call('POST', '/api/pair', { code, name: 'x' })).statusCode).toBe(429);
  });

  it('keeps at least one parent', async () => {
    const { wall, parent, unlock } = await setUp(server);
    await unlock();
    expect((await wall.call('DELETE', `/api/members/${parent.id}`)).statusCode).toBe(409);
    expect((await wall.call('PATCH', `/api/members/${parent.id}`, { role: 'kid' })).statusCode).toBe(409);
  });
});

import { request as httpRequest, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { secretStore } from '../src/secrets.js';
import { loadConfig } from '../src/config.js';
import { secrets } from '../src/db/schema.js';
import { setUp, testServer } from './helpers.js';

let server: Awaited<ReturnType<typeof testServer>>;
beforeEach(async () => {
  server = await testServer();
});
afterEach(async () => server.close());

describe('live updates', () => {
  it('tells a connected screen about a change within 2 seconds', async () => {
    const { wall, unlock } = await setUp(server);
    await unlock();
    await server.app.listen({ port: 0, host: '127.0.0.1' });
    const { port } = server.app.server.address() as AddressInfo;
    const stream = await new Promise<IncomingMessage>((resolve) => {
      httpRequest(
        { port, path: '/api/events', headers: { cookie: `hub_device=${wall.jar.get('hub_device')}` } },
        resolve,
      ).end();
    });
    const event = new Promise<string>((resolve) => {
      stream.on('data', (chunk: Buffer) => chunk.toString().startsWith('data:') && resolve(chunk.toString()));
    });
    await wall.call('PATCH', '/api/settings', { uiScale: 1.2 });
    await expect(event).resolves.toContain('"topic":"settings"');
    stream.destroy();
  }, 2000);
});

describe('settings and members', () => {
  it('changes only the settings sent', async () => {
    const { wall, unlock } = await setUp(server);
    await unlock();
    await wall.call('PATCH', '/api/settings', { timeZone: 'America/Denver' });
    const settings = (await wall.call('PATCH', '/api/settings', { uiScale: 1.2 })).json();
    expect(settings).toEqual({ timeZone: 'America/Denver', uiScale: 1.2, homeIdleSeconds: 180 });
    expect((await wall.call('PATCH', '/api/settings', { nope: 1 })).statusCode).toBe(400);
  });

  it('stores a member photo resized and without metadata', async () => {
    const { wall, kid, unlock } = await setUp(server);
    await unlock();
    const input = await sharp({ create: { width: 800, height: 600, channels: 3, background: '#336' } })
      .withExif({ IFD0: { Copyright: 'secret-location' } })
      .jpeg()
      .toBuffer();
    const put = await wall.call('PUT', `/api/members/${kid.id}/photo`, input, { 'content-type': 'image/jpeg' });
    expect(put.statusCode).toBe(200);
    const get = await wall.call('GET', `/api/members/${kid.id}/photo`);
    const meta = await sharp(get.rawPayload).metadata();
    expect([meta.width, meta.height, meta.exif]).toEqual([256, 256, undefined]);
  });
});

describe('secrets', () => {
  it('stores values encrypted and binds them to their name', async () => {
    const { db } = server.context;
    const store = secretStore(db, server.context.config.key);
    store.set('imap.password', 'hunter2');
    expect(store.get('imap.password')).toBe('hunter2');
    const row = db.select().from(secrets).get()!;
    expect(JSON.stringify(row)).not.toContain('hunter2');
    db.update(secrets).set({ key: 'other' }).run();
    expect(() => store.get('other')).toThrow();
  });

  it('refuses to start without a valid key', () => {
    expect(() => loadConfig({})).toThrow(/APP_ENCRYPTION_KEY/);
    expect(() => loadConfig({ APP_ENCRYPTION_KEY: 'short' })).toThrow(/32 bytes/);
  });
});

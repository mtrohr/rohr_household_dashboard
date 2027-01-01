import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { LightMyRequestResponse } from 'fastify';
import { buildApp } from '../src/app.js';
import type { Integrations } from '../src/calendar/sync.js';
import { loadConfig } from '../src/config.js';

export const KEY = Buffer.alloc(32, 7).toString('base64');

export async function testServer(integrations?: Integrations) {
  const dir = mkdtempSync(join(tmpdir(), 'hub-'));
  const server = await buildApp(
    loadConfig({ APP_ENCRYPTION_KEY: KEY, DATA_DIR: dir }),
    integrations ? { integrations } : {},
  );
  await server.app.ready();
  return {
    ...server,
    async close() {
      await server.app.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

type Server = Awaited<ReturnType<typeof testServer>>;

/** A browser stand-in: keeps cookies and sends the CSRF header. */
export function client({ app }: Server) {
  const jar = new Map<string, string>();
  async function call(
    method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
    url: string,
    body?: object | Buffer,
    headers: Record<string, string> = {},
  ): Promise<LightMyRequestResponse> {
    const response = await app.inject({
      method,
      url,
      cookies: Object.fromEntries(jar),
      headers: { 'x-family-hub': '1', ...headers },
      ...(body ? { payload: body } : {}),
    });
    for (const c of response.cookies) {
      if (c.value) jar.set(c.name, c.value);
      else jar.delete(c.name);
    }
    return response;
  }
  return { call, jar };
}

export const household = {
  members: [
    { name: 'Alex', color: '#8a3b12', initial: 'A', role: 'parent', pin: '1234' },
    { name: 'Sam', color: '#1f5f4a', initial: 'S', role: 'kid' },
  ],
  device: { name: 'Kitchen wall', kind: 'wall' },
};

export async function setUp(server: Server) {
  const wall = client(server);
  await wall.call('POST', '/api/setup', household);
  const members = (await wall.call('GET', '/api/members')).json() as { id: string; name: string; role: string }[];
  const parent = members.find((m) => m.role === 'parent')!;
  const kid = members.find((m) => m.role === 'kid')!;
  const unlock = () => wall.call('POST', '/api/auth/pin', { memberId: parent.id, pin: '1234' });
  return { wall, parent, kid, unlock };
}

import { and, eq, isNull } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { type Db, now, stamps } from '../db/index.js';
import { devices, members, parentAuth, parentSessions } from '../db/schema.js';
import { hashToken, newToken, verifyPin } from './crypto.js';

/** open: anyone. device: a paired screen or phone. parent: paired device with a PIN session. */
export type Access = 'open' | 'device' | 'parent';

declare module 'fastify' {
  interface FastifyContextConfig {
    access?: Access;
  }
  interface FastifyRequest {
    device: typeof devices.$inferSelect | null;
    parentId: string | null;
  }
}

export const DEVICE_COOKIE = 'hub_device';
export const PARENT_COOKIE = 'hub_parent';
/** Browsers require a preflight for custom headers, so other sites cannot send this. */
export const CSRF_HEADER = 'x-family-hub';

const IDLE_MINUTES = { wall: 5, phone: 30 } as const;
const MAX_FAILURES = 5;
const minutesFromNow = (m: number) => new Date(Date.now() + m * 60_000).toISOString();

export function setAuthCookie(
  request: FastifyRequest,
  reply: FastifyReply,
  name: string,
  value: string,
  maxAge?: number,
) {
  const secure = request.protocol === 'https' || request.headers['x-forwarded-proto'] === 'https';
  reply.setCookie(name, value, {
    path: '/',
    httpOnly: true,
    sameSite: 'strict',
    secure,
    ...(maxAge === undefined ? {} : { maxAge }),
  });
}

export function createDevice(db: Db, name: string, kind: 'wall' | 'phone') {
  const token = newToken();
  const id = crypto.randomUUID();
  db.insert(devices)
    .values({ id, name, kind, tokenHash: hashToken(token), ...stamps() })
    .run();
  return { id, token };
}

export type PinResult = { ok: true; token: string } | { ok: false; lockedUntil: string | null };

export function loginParent(
  db: Db,
  device: { id: string; kind: 'wall' | 'phone' },
  memberId: string,
  pin: string,
): PinResult {
  const row = db
    .select({ auth: parentAuth })
    .from(parentAuth)
    .innerJoin(members, eq(members.id, parentAuth.memberId))
    .where(and(eq(parentAuth.memberId, memberId), eq(members.role, 'parent'), eq(members.archived, false)))
    .get();
  if (!row) return { ok: false, lockedUntil: null };
  const { auth } = row;
  if (auth.lockedUntil && auth.lockedUntil > now()) return { ok: false, lockedUntil: auth.lockedUntil };

  if (!verifyPin(pin, auth.pinHash)) {
    const failedCount = auth.failedCount + 1;
    // 1 minute after 5 misses, then doubling, capped at one day.
    const lockedUntil =
      failedCount >= MAX_FAILURES ? minutesFromNow(Math.min(2 ** (failedCount - MAX_FAILURES), 1440)) : null;
    db.update(parentAuth)
      .set({ failedCount, lockedUntil, updatedAt: now() })
      .where(eq(parentAuth.memberId, memberId))
      .run();
    return { ok: false, lockedUntil };
  }

  db.update(parentAuth)
    .set({ failedCount: 0, lockedUntil: null, updatedAt: now() })
    .where(eq(parentAuth.memberId, memberId))
    .run();
  const token = newToken();
  db.insert(parentSessions)
    .values({
      tokenHash: hashToken(token),
      deviceId: device.id,
      memberId,
      expiresAt: minutesFromNow(IDLE_MINUTES[device.kind]),
      ...stamps(),
    })
    .run();
  return { ok: true, token };
}

export function logoutParent(db: Db, token: string) {
  db.delete(parentSessions)
    .where(eq(parentSessions.tokenHash, hashToken(token)))
    .run();
}

function findDevice(db: Db, token: string | undefined) {
  if (!token) return null;
  const device = db
    .select()
    .from(devices)
    .where(and(eq(devices.tokenHash, hashToken(token)), isNull(devices.revokedAt)))
    .get();
  return device ?? null;
}

/** Returns the parent for a live session on this device and slides its expiry. */
function findParent(db: Db, device: { id: string; kind: 'wall' | 'phone' }, token: string | undefined) {
  if (!token) return null;
  const tokenHash = hashToken(token);
  const session = db
    .select({ session: parentSessions })
    .from(parentSessions)
    .innerJoin(members, eq(members.id, parentSessions.memberId))
    .where(
      and(
        eq(parentSessions.tokenHash, tokenHash),
        eq(parentSessions.deviceId, device.id),
        eq(members.role, 'parent'),
        eq(members.archived, false),
      ),
    )
    .get()?.session;
  if (!session || session.expiresAt <= now()) return null;
  db.update(parentSessions)
    .set({ expiresAt: minutesFromNow(IDLE_MINUTES[device.kind]), updatedAt: now() })
    .where(eq(parentSessions.tokenHash, tokenHash))
    .run();
  return session.memberId;
}

/** Enforces the access level declared on every API route. A route without one stops the server. */
export function registerAccess(app: FastifyInstance, db: Db) {
  app.decorateRequest('device', null);
  app.decorateRequest('parentId', null);

  app.addHook('onRoute', (route) => {
    if (route.url.startsWith('/api/') && !route.config?.access) {
      throw new Error(`Route ${String(route.method)} ${route.url} has no access level`);
    }
  });

  app.addHook('onRequest', async (request, reply) => {
    const access = request.routeOptions.config.access;
    if (!access) return;
    if (!['GET', 'HEAD'].includes(request.method) && request.headers[CSRF_HEADER] !== '1') {
      return reply.code(403).send({ error: 'missing_header' });
    }
    request.device = findDevice(db, request.cookies[DEVICE_COOKIE]);
    if (access === 'open') return;
    if (!request.device) return reply.code(401).send({ error: 'not_paired' });
    request.parentId = findParent(db, request.device, request.cookies[PARENT_COOKIE]);
    if (access === 'parent' && !request.parentId) return reply.code(401).send({ error: 'pin_required' });
  });
}

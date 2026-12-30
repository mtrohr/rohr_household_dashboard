import { pairingCodeRequestSchema, pairSchema, pinLoginSchema } from '@hub/shared';
import { and, asc, eq, gt, isNull } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  createDevice,
  DEVICE_COOKIE,
  loginParent,
  logoutParent,
  PARENT_COOKIE,
  setAuthCookie,
} from '../auth/access.js';
import { hashToken, newPairingCode } from '../auth/crypto.js';
import type { Context } from '../context.js';
import { now, stamps } from '../db/index.js';
import { devices, members, pairingCodes } from '../db/schema.js';

const YEAR = 60 * 60 * 24 * 365;
const CODE_MINUTES = 10;
const MAX_BAD_CODES = 10;

export function deviceRoutes(app: FastifyInstance, { db, live }: Context) {
  // Global, not per address: a 6-digit code must not be guessable from many addresses at once.
  let badCodes: number[] = [];

  app.post('/api/pair/codes', { config: { access: 'parent' } }, (request) => {
    const { kind } = pairingCodeRequestSchema.parse(request.body);
    const code = newPairingCode();
    const expiresAt = new Date(Date.now() + CODE_MINUTES * 60_000).toISOString();
    db.delete(pairingCodes).run();
    db.insert(pairingCodes)
      .values({ codeHash: hashToken(code), kind, expiresAt, ...stamps() })
      .run();
    return { code, expiresAt };
  });

  app.post('/api/pair', { config: { access: 'open' } }, (request, reply) => {
    const { code, name } = pairSchema.parse(request.body);
    const windowStart = Date.now() - CODE_MINUTES * 60_000;
    badCodes = badCodes.filter((t) => t > windowStart);
    if (badCodes.length >= MAX_BAD_CODES) return reply.code(429).send({ error: 'too_many_attempts' });

    const claimed = db
      .update(pairingCodes)
      .set({ usedAt: now(), updatedAt: now() })
      .where(
        and(eq(pairingCodes.codeHash, hashToken(code)), isNull(pairingCodes.usedAt), gt(pairingCodes.expiresAt, now())),
      )
      .returning()
      .get();
    if (!claimed) {
      badCodes.push(Date.now());
      if (badCodes.length >= MAX_BAD_CODES) db.delete(pairingCodes).run();
      return reply.code(400).send({ error: 'bad_code' });
    }
    const device = createDevice(db, name, claimed.kind);
    setAuthCookie(request, reply, DEVICE_COOKIE, device.token, YEAR);
    live.publish('devices');
    return { ok: true, kind: claimed.kind };
  });

  app.get('/api/devices', { config: { access: 'parent' } }, (request) =>
    db
      .select()
      .from(devices)
      .where(isNull(devices.revokedAt))
      .orderBy(asc(devices.createdAt))
      .all()
      .map((d) => ({ id: d.id, name: d.name, kind: d.kind, current: d.id === request.device!.id })),
  );

  app.delete('/api/devices/:id', { config: { access: 'parent' } }, (request, reply) => {
    const { id } = z.object({ id: z.uuid() }).parse(request.params);
    const revoked = db.update(devices).set({ revokedAt: now(), updatedAt: now() }).where(eq(devices.id, id)).run();
    if (!revoked.changes) return reply.code(404).send({ error: 'not_found' });
    live.disconnect(id);
    live.publish('devices');
    return { ok: true };
  });

  /** Names for the PIN screen. */
  app.get('/api/auth/parents', { config: { access: 'device' } }, () =>
    db
      .select({ id: members.id, name: members.name })
      .from(members)
      .where(and(eq(members.role, 'parent'), eq(members.archived, false)))
      .orderBy(asc(members.sort), asc(members.name))
      .all(),
  );

  app.get('/api/auth/session', { config: { access: 'device' } }, (request) => ({
    parentId: request.parentId,
    deviceKind: request.device!.kind,
  }));

  app.post('/api/auth/pin', { config: { access: 'device' } }, (request, reply) => {
    const { memberId, pin } = pinLoginSchema.parse(request.body);
    const result = loginParent(db, request.device!, memberId, pin);
    if (!result.ok) {
      return reply
        .code(result.lockedUntil ? 429 : 401)
        .send({ error: result.lockedUntil ? 'locked' : 'wrong_pin', lockedUntil: result.lockedUntil });
    }
    setAuthCookie(request, reply, PARENT_COOKIE, result.token);
    return { ok: true };
  });

  app.post('/api/auth/lock', { config: { access: 'device' } }, (request, reply) => {
    const token = request.cookies[PARENT_COOKIE];
    if (token) logoutParent(db, token);
    reply.clearCookie(PARENT_COOKIE, { path: '/' });
    return { ok: true };
  });
}

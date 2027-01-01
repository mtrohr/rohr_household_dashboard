import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { memberInputSchema, type Member, pinSchema, settingsSchema, setupSchema } from '@hub/shared';
import { and, asc, eq, ne } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply } from 'fastify';
import sharp from 'sharp';
import { z } from 'zod';
import { createDevice, DEVICE_COOKIE, setAuthCookie } from '../auth/access.js';
import { hashPin } from '../auth/crypto.js';
import { rebuildAll } from '../calendar/store.js';
import type { Context } from '../context.js';
import { now, stamps } from '../db/index.js';
import { auditLog, members, parentAuth, parentSessions } from '../db/schema.js';
import { readSettings, writeSettings } from '../settings.js';

const YEAR = 60 * 60 * 24 * 365;
const idParams = z.object({ id: z.uuid() });
const toMember = (row: typeof members.$inferSelect): Member => ({
  id: row.id,
  name: row.name,
  color: row.color as Member['color'],
  initial: row.initial,
  role: row.role,
  sort: row.sort,
  hasPhoto: row.photoPath !== null,
});

export function householdRoutes(app: FastifyInstance, { db, config, live }: Context) {
  const photoDir = join(config.dataDir, 'photos', 'members');
  const setupDone = () => db.select().from(parentAuth).limit(1).get() !== undefined;
  const activeMember = (id: string) =>
    db
      .select()
      .from(members)
      .where(and(eq(members.id, id), eq(members.archived, false)))
      .get();
  const audit = (actor: string, action: string, target: string) =>
    db
      .insert(auditLog)
      .values({ id: crypto.randomUUID(), actor, action, target, ...stamps() })
      .run();
  const isLastParent = (id: string) =>
    !db
      .select()
      .from(members)
      .where(and(eq(members.role, 'parent'), eq(members.archived, false), ne(members.id, id)))
      .get();
  const notFound = (reply: FastifyReply) => reply.code(404).send({ error: 'not_found' });

  app.get('/api/setup/status', { config: { access: 'open' } }, (request) => ({
    needsSetup: !setupDone(),
    paired: request.device !== null,
  }));

  app.post('/api/setup', { config: { access: 'open' } }, (request, reply) => {
    const body = setupSchema.parse(request.body);
    const timeZone = settingsSchema.shape.timeZone.parse(body.timeZone);
    // The check and the inserts share one transaction, so only the first setup wins.
    const device = db.transaction(() => {
      if (setupDone()) return null;
      for (const { pin, ...input } of body.members) {
        const id = crypto.randomUUID();
        db.insert(members)
          .values({ id, ...input, ...stamps() })
          .run();
        if (pin)
          db.insert(parentAuth)
            .values({ memberId: id, pinHash: hashPin(pin), ...stamps() })
            .run();
      }
      writeSettings(db, { timeZone });
      return createDevice(db, body.device.name, body.device.kind);
    });
    if (!device) return reply.code(409).send({ error: 'already_set_up' });
    setAuthCookie(request, reply, DEVICE_COOKIE, device.token, YEAR);
    return { ok: true };
  });

  app.get('/api/members', { config: { access: 'device' } }, () =>
    db
      .select()
      .from(members)
      .where(eq(members.archived, false))
      .orderBy(asc(members.sort), asc(members.name))
      .all()
      .map(toMember),
  );

  app.post('/api/members', { config: { access: 'parent' } }, (request, reply) => {
    const body = memberInputSchema.extend({ pin: pinSchema.optional() }).parse(request.body);
    const { pin, ...input } = body;
    if ((input.role === 'parent') !== (pin !== undefined)) {
      return reply.code(400).send({ error: 'parents_need_a_pin_and_kids_have_none' });
    }
    const id = crypto.randomUUID();
    db.transaction(() => {
      db.insert(members)
        .values({ id, ...input, ...stamps() })
        .run();
      if (pin)
        db.insert(parentAuth)
          .values({ memberId: id, pinHash: hashPin(pin), ...stamps() })
          .run();
      audit(request.parentId!, 'member.create', id);
    });
    live.publish('members');
    return reply.code(201).send({ id });
  });

  app.patch('/api/members/:id', { config: { access: 'parent' } }, (request, reply) => {
    const { id } = idParams.parse(request.params);
    const body = memberInputSchema.partial().extend({ pin: pinSchema.optional() }).parse(request.body);
    const current = activeMember(id);
    if (!current) return notFound(reply);
    const { pin, ...changes } = body;
    // Zod fills the sort default on partial input, so keep only what the caller sent.
    const sent = Object.fromEntries(Object.entries(changes).filter(([k]) => k in (request.body as object)));
    const role = changes.role ?? current.role;
    if (current.role === 'parent' && role === 'kid' && isLastParent(id)) {
      return reply.code(409).send({ error: 'last_parent' });
    }
    if (role === 'kid' && pin) return reply.code(400).send({ error: 'only_parents_have_a_pin' });
    if (role === 'parent' && current.role === 'kid' && !pin)
      return reply.code(400).send({ error: 'pin_required_for_parent' });

    db.transaction(() => {
      db.update(members)
        .set({ ...sent, updatedAt: now() })
        .where(eq(members.id, id))
        .run();
      if (role === 'kid') {
        db.delete(parentAuth).where(eq(parentAuth.memberId, id)).run();
        db.delete(parentSessions).where(eq(parentSessions.memberId, id)).run();
      }
      if (pin) {
        const pinHash = hashPin(pin);
        db.insert(parentAuth)
          .values({ memberId: id, pinHash, ...stamps() })
          .onConflictDoUpdate({
            target: parentAuth.memberId,
            set: { pinHash, failedCount: 0, lockedUntil: null, updatedAt: now() },
          })
          .run();
      }
      audit(request.parentId!, 'member.update', id);
    });
    live.publish('members');
    return { ok: true };
  });

  app.delete('/api/members/:id', { config: { access: 'parent' } }, (request, reply) => {
    const { id } = idParams.parse(request.params);
    const current = activeMember(id);
    if (!current) return notFound(reply);
    if (current.role === 'parent' && isLastParent(id)) return reply.code(409).send({ error: 'last_parent' });
    db.transaction(() => {
      db.update(members).set({ archived: true, photoPath: null, updatedAt: now() }).where(eq(members.id, id)).run();
      db.delete(parentAuth).where(eq(parentAuth.memberId, id)).run();
      db.delete(parentSessions).where(eq(parentSessions.memberId, id)).run();
      audit(request.parentId!, 'member.delete', id);
    });
    rmSync(join(photoDir, `${id}.jpg`), { force: true });
    live.publish('members');
    return { ok: true };
  });

  app.put(
    '/api/members/:id/photo',
    { config: { access: 'parent' }, bodyLimit: 15 * 1024 * 1024 },
    async (request, reply) => {
      const { id } = idParams.parse(request.params);
      if (!activeMember(id)) return notFound(reply);
      if (!Buffer.isBuffer(request.body)) return reply.code(415).send({ error: 'send_a_jpeg_png_or_webp' });
      mkdirSync(photoDir, { recursive: true });
      const file = join(photoDir, `${id}.jpg`);
      try {
        // rotate() applies EXIF orientation. sharp drops all other metadata, location included.
        await sharp(request.body)
          .rotate()
          .resize(256, 256, { fit: 'cover', position: 'attention' })
          .jpeg()
          .toFile(file);
      } catch {
        return reply.code(400).send({ error: 'unreadable_image' });
      }
      db.update(members).set({ photoPath: file, updatedAt: now() }).where(eq(members.id, id)).run();
      live.publish('members');
      return { ok: true };
    },
  );

  app.get('/api/members/:id/photo', { config: { access: 'device' } }, async (request, reply) => {
    const { id } = idParams.parse(request.params);
    if (!activeMember(id)?.photoPath) return notFound(reply);
    return reply.header('cache-control', 'private, no-cache').type('image/jpeg').sendFile(`${id}.jpg`, photoDir);
  });

  app.get('/api/settings/public', { config: { access: 'device' } }, () => readSettings(db));

  app.patch('/api/settings', { config: { access: 'parent' } }, (request) => {
    const body = z.record(z.string(), z.unknown()).parse(request.body);
    const parsed = settingsSchema.partial().strict().parse(body);
    const sent = Object.fromEntries(Object.entries(parsed).filter(([k]) => k in body));
    writeSettings(db, sent);
    // All-day and floating times move with the zone, so expand the calendar again.
    if ('timeZone' in sent) {
      rebuildAll(db);
      live.publish('calendar');
    }
    audit(request.parentId!, 'settings.update', Object.keys(sent).join(','));
    live.publish('settings');
    return readSettings(db);
  });
}

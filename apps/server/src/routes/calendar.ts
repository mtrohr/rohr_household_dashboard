import {
  calendarAccountSchema,
  type CalendarAccount,
  calendarPatchSchema,
  hubEventSchema,
  icloudAccountSchema,
  rangeSchema,
} from '@hub/shared';
import { and, asc, eq, isNull } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import { hashToken, newToken } from '../auth/crypto.js';
import { buildCalendar } from '../calendar/expand.js';
import { liveHubEvents, readCalendar, rebuildCalendar, rebuildHubEvent } from '../calendar/store.js';
import { type CalendarSync, secretName } from '../calendar/sync.js';
import type { Context } from '../context.js';
import { now, stamps } from '../db/index.js';
import { auditLog, calendarAccounts, calendars, feedTokens, hubEvents, members } from '../db/schema.js';
import { readSettings } from '../settings.js';

const idParams = z.object({ id: z.uuid() });
const occurrenceSchema = z.object({ occurrence: z.string().max(30).optional() });

export function calendarRoutes(app: FastifyInstance, { db, live }: Context, sync: CalendarSync) {
  const notFound = (reply: FastifyReply) => reply.code(404).send({ error: 'not_found' });
  const audit = (actor: string, action: string, target: string) =>
    db
      .insert(auditLog)
      .values({ id: crypto.randomUUID(), actor, action, target, ...stamps() })
      .run();
  const hubEvent = (id: string) => db.select().from(hubEvents).where(eq(hubEvents.id, id)).get();
  const unknownMember = (id: string | null | undefined) =>
    !!id &&
    !db
      .select()
      .from(members)
      .where(and(eq(members.id, id), eq(members.archived, false)))
      .get();

  app.get('/api/calendar', { config: { access: 'device' } }, (request) => {
    const { from, to } = rangeSchema.parse(request.query);
    return readCalendar(db, from, to);
  });

  app.post('/api/calendar/refresh', { config: { access: 'device' } }, async () => {
    await sync.run();
    return { ok: true };
  });

  /* Family Hub events */

  const eventChanged = (id: string) => {
    rebuildHubEvent(db, id);
    live.publish('calendar');
  };

  app.post('/api/hub-events', { config: { access: 'device' } }, (request, reply) => {
    const input = hubEventSchema.parse(request.body);
    if (unknownMember(input.memberId)) return reply.code(400).send({ error: 'unknown_member' });
    const id = crypto.randomUUID();
    db.insert(hubEvents)
      .values({
        id,
        inputJson: JSON.stringify(input),
        timeZone: readSettings(db).timeZone,
        memberId: input.memberId,
        ...stamps(),
      })
      .run();
    eventChanged(id);
    return reply.code(201).send({ id });
  });

  app.put('/api/hub-events/:id', { config: { access: 'device' } }, (request, reply) => {
    const { id } = idParams.parse(request.params);
    const input = hubEventSchema.parse(request.body);
    const row = hubEvent(id);
    if (!row || row.deletedAt) return notFound(reply);
    if (unknownMember(input.memberId)) return reply.code(400).send({ error: 'unknown_member' });
    const before = hubEventSchema.parse(JSON.parse(row.inputJson));
    // Removed days belong to the old schedule, so a new schedule starts clean.
    const moved = (['startDate', 'startTime', 'repeat', 'allDay'] as const).some((k) => before[k] !== input[k]);
    db.update(hubEvents)
      .set({
        inputJson: JSON.stringify(input),
        memberId: input.memberId,
        exdatesJson: moved ? '[]' : row.exdatesJson,
        sequence: row.sequence + 1,
        updatedAt: now(),
      })
      .where(eq(hubEvents.id, id))
      .run();
    eventChanged(id);
    return { ok: true };
  });

  /** Removes one occurrence or the whole event. Both can be undone, so neither asks first. */
  app.delete('/api/hub-events/:id', { config: { access: 'device' } }, (request, reply) => {
    const { id } = idParams.parse(request.params);
    const { occurrence } = occurrenceSchema.parse(request.query);
    const row = hubEvent(id);
    if (!row || row.deletedAt) return notFound(reply);
    const exdates = JSON.parse(row.exdatesJson) as string[];
    db.update(hubEvents)
      .set({
        ...(occurrence
          ? { exdatesJson: JSON.stringify([...new Set([...exdates, occurrence])]) }
          : { deletedAt: now() }),
        sequence: row.sequence + 1,
        updatedAt: now(),
      })
      .where(eq(hubEvents.id, id))
      .run();
    eventChanged(id);
    return { ok: true };
  });

  app.post('/api/hub-events/:id/restore', { config: { access: 'device' } }, (request, reply) => {
    const { id } = idParams.parse(request.params);
    const { occurrence } = occurrenceSchema.parse(request.query);
    const row = hubEvent(id);
    if (!row) return notFound(reply);
    const exdates = JSON.parse(row.exdatesJson) as string[];
    db.update(hubEvents)
      .set({
        ...(occurrence
          ? { exdatesJson: JSON.stringify(exdates.filter((d) => d !== occurrence)) }
          : { deletedAt: null }),
        sequence: row.sequence + 1,
        updatedAt: now(),
      })
      .where(eq(hubEvents.id, id))
      .run();
    eventChanged(id);
    return { ok: true };
  });

  /* Accounts and calendars */

  const account = (id: string) => db.select().from(calendarAccounts).where(eq(calendarAccounts.id, id)).get();

  app.get('/api/calendar-accounts', { config: { access: 'parent' } }, (): CalendarAccount[] => {
    const all = db.select().from(calendars).orderBy(asc(calendars.name)).all();
    return db
      .select()
      .from(calendarAccounts)
      .orderBy(asc(calendarAccounts.createdAt))
      .all()
      .map((a) => ({
        id: a.id,
        kind: a.kind,
        label: a.label,
        status: a.status,
        lastOkAt: a.lastOkAt,
        lastError: a.lastError,
        calendars: all
          .filter((c) => c.accountId === a.id)
          .map((c) => ({ id: c.id, name: c.name, shown: c.shown, memberId: c.memberId })),
      }));
  });

  app.post('/api/calendar-accounts', { config: { access: 'parent' } }, async (request, reply) => {
    const body = calendarAccountSchema.parse(request.body);
    const id = crypto.randomUUID();
    const label = body.kind === 'icloud' ? body.username : body.label;
    const row = {
      id,
      kind: body.kind,
      label,
      username: body.kind === 'icloud' ? body.username : null,
      ...stamps(),
    };
    db.insert(calendarAccounts).values(row).run();
    sync.secrets.set(secretName(id), body.kind === 'icloud' ? body.password : body.url);
    if (body.kind === 'ics') {
      // A parent added this link on purpose, so show it right away.
      db.insert(calendars)
        .values({ id: crypto.randomUUID(), accountId: id, url: '', name: body.label, shown: true, ...stamps() })
        .run();
    }
    // Try it now, so a wrong password or link is reported while the form is open.
    await sync.syncAccount({ ...account(id)! });
    const result = account(id)!;
    if (result.status !== 'ok') {
      db.delete(calendarAccounts).where(eq(calendarAccounts.id, id)).run();
      sync.secrets.delete(secretName(id));
      return reply.code(400).send({
        error: result.status === 'auth_failed' ? 'password_refused' : 'calendar_unreachable',
      });
    }
    audit(request.parentId!, 'calendar.account.create', id);
    live.publish('calendar');
    return reply.code(201).send({ id });
  });

  /** A new app-specific password after the old one stopped working. */
  app.patch('/api/calendar-accounts/:id', { config: { access: 'parent' } }, async (request, reply) => {
    const { id } = idParams.parse(request.params);
    const { password } = icloudAccountSchema.pick({ password: true }).parse(request.body);
    const current = account(id);
    if (!current || current.kind !== 'icloud') return notFound(reply);
    sync.secrets.set(secretName(id), password);
    await sync.syncAccount(current);
    const result = account(id)!;
    audit(request.parentId!, 'calendar.account.password', id);
    live.publish('calendar');
    if (result.status === 'auth_failed') return reply.code(400).send({ error: 'password_refused' });
    return { ok: true };
  });

  app.delete('/api/calendar-accounts/:id', { config: { access: 'parent' } }, (request, reply) => {
    const { id } = idParams.parse(request.params);
    if (!account(id)) return notFound(reply);
    db.delete(calendarAccounts).where(eq(calendarAccounts.id, id)).run();
    sync.secrets.delete(secretName(id));
    audit(request.parentId!, 'calendar.account.delete', id);
    live.publish('calendar');
    return { ok: true };
  });

  app.patch('/api/calendars/:id', { config: { access: 'parent' } }, (request, reply) => {
    const { id } = idParams.parse(request.params);
    const patch = calendarPatchSchema.parse(request.body);
    const current = db.select().from(calendars).where(eq(calendars.id, id)).get();
    if (!current) return notFound(reply);
    if (unknownMember(patch.memberId)) return reply.code(400).send({ error: 'unknown_member' });
    // Fetch afresh when a calendar comes back, even if its CTag has not moved.
    const returning = patch.shown === true && !current.shown;
    db.update(calendars)
      .set({ ...patch, ...(returning ? { ctag: null } : {}), updatedAt: now() })
      .where(eq(calendars.id, id))
      .run();
    if (returning) {
      rebuildCalendar(db, id);
      void sync.run().catch(() => undefined);
    }
    live.publish('calendar');
    return { ok: true };
  });

  /* The Family Hub feed */

  app.get('/api/feed-tokens', { config: { access: 'parent' } }, () => ({
    active: !!db.select().from(feedTokens).where(isNull(feedTokens.revokedAt)).get(),
  }));

  /** A new secret address. Any earlier one stops working. The token is shown this once. */
  app.post('/api/feed-tokens', { config: { access: 'parent' } }, (request, reply) => {
    const token = newToken();
    const id = crypto.randomUUID();
    db.transaction(() => {
      db.update(feedTokens).set({ revokedAt: now() }).where(isNull(feedTokens.revokedAt)).run();
      db.insert(feedTokens)
        .values({ id, tokenHash: hashToken(token), ...stamps() })
        .run();
    });
    audit(request.parentId!, 'feed.create', id);
    return reply.code(201).send({ path: `/api/feed/${token}.ics` });
  });

  app.delete('/api/feed-tokens', { config: { access: 'parent' } }, (request) => {
    db.update(feedTokens).set({ revokedAt: now() }).where(isNull(feedTokens.revokedAt)).run();
    audit(request.parentId!, 'feed.revoke', 'all');
    return { ok: true };
  });

  // The address is the password, so this route stays out of the request log.
  app.get('/api/feed/:file', { config: { access: 'open' }, logLevel: 'silent' }, (request, reply) => {
    const { file } = z.object({ file: z.string().max(100) }).parse(request.params);
    const live = db
      .select()
      .from(feedTokens)
      .where(and(eq(feedTokens.tokenHash, hashToken(file.replace(/\.ics$/, ''))), isNull(feedTokens.revokedAt)))
      .get();
    if (!live) return notFound(reply);
    return reply
      .header('cache-control', 'private, no-cache')
      .type('text/calendar; charset=utf-8')
      .send(buildCalendar(liveHubEvents(db), 'Family Hub'));
  });
}

import cookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyError } from 'fastify';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { z, ZodError } from 'zod';
import { registerAccess } from './auth/access.js';
import { createCalendarSync, type Integrations, realIntegrations } from './calendar/sync.js';
import type { Config } from './config.js';
import type { Context } from './context.js';
import { openDatabase } from './db/index.js';
import { LiveHub } from './live.js';
import { calendarRoutes } from './routes/calendar.js';
import { deviceRoutes } from './routes/devices.js';
import { householdRoutes } from './routes/household.js';
import { systemRoutes } from './routes/system.js';

export async function buildApp(config: Config, options: { logger?: boolean; integrations?: Integrations } = {}) {
  const app = Fastify({
    logger: options.logger
      ? { redact: ['req.headers.cookie', 'req.headers.authorization', 'res.headers["set-cookie"]'] }
      : false,
  });
  const context: Context = { ...openDatabase(config.dataDir), config, live: new LiveHub() };

  app.addContentTypeParser(['image/jpeg', 'image/png', 'image/webp'], { parseAs: 'buffer' }, (_req, body, done) =>
    done(null, body),
  );
  app.addHook('onSend', async (_request, reply) => {
    reply.header(
      'content-security-policy',
      "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'",
    );
    reply.header('x-content-type-options', 'nosniff');
    reply.header('referrer-policy', 'no-referrer');
  });
  app.setErrorHandler((error: FastifyError, request, reply) => {
    if (error instanceof ZodError) {
      return reply.code(400).send({ error: 'invalid_input', details: z.flattenError(error) });
    }
    const status = error.statusCode ?? 500;
    if (status >= 500) request.log.error(error);
    return reply.code(status).send({ error: status >= 500 ? 'server_error' : error.message });
  });

  await app.register(cookie);
  const webDir = config.webDir ? resolve(config.webDir) : undefined;
  const serveWeb = webDir !== undefined && existsSync(webDir);
  await app.register(fastifyStatic, serveWeb ? { root: webDir } : { root: config.dataDir, serve: false });

  registerAccess(app, context.db);
  householdRoutes(app, context);
  deviceRoutes(app, context);
  systemRoutes(app, context);
  const calendarSync = createCalendarSync(context, options.integrations ?? realIntegrations);
  calendarRoutes(app, context, calendarSync);

  if (serveWeb) {
    app.setNotFoundHandler((request, reply) =>
      request.url.startsWith('/api/') ? reply.code(404).send({ error: 'not_found' }) : reply.sendFile('index.html'),
    );
  }

  app.addHook('preClose', async () => context.live.disconnect());
  app.addHook('onClose', async () => context.sqlite.close());
  return { app, context, calendarSync };
}

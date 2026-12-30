import type { FastifyInstance } from 'fastify';
import type { Context } from '../context.js';

const HEARTBEAT_MS = 25_000;

export function systemRoutes(app: FastifyInstance, { sqlite, config, live }: Context) {
  app.get('/api/health', { config: { access: 'open' } }, () => {
    sqlite.prepare('select 1').get();
    return { ok: true };
  });

  app.get('/api/version', { config: { access: 'open' } }, () => ({ version: config.version }));

  app.get('/api/events', { config: { access: 'device' } }, (request, reply) => {
    reply.hijack();
    const out = reply.raw;
    out.writeHead(200, {
      'content-type': 'text/event-stream',
      'cache-control': 'no-store',
      'x-accel-buffering': 'no',
    });
    out.write('retry: 2000\n\n');
    const unsubscribe = live.subscribe(
      request.device!.id,
      (event) => out.write(`data: ${JSON.stringify(event)}\n\n`),
      () => out.end(),
    );
    const heartbeat = setInterval(() => out.write(': ping\n\n'), HEARTBEAT_MS);
    out.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  });
}

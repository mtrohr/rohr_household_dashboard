import { buildApp } from './app.js';
import { loadConfig } from './config.js';

const config = loadConfig();
const { app, calendarSync } = await buildApp(config, { logger: true });

let stopSync = (): void => undefined;
app.addHook('preClose', async () => stopSync());

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => void app.close().then(() => process.exit(0)));
}

await app.listen({ port: config.port, host: config.host });
stopSync = calendarSync.start();

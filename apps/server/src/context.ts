import type { Config } from './config.js';
import type { openDatabase } from './db/index.js';
import type { LiveHub } from './live.js';

export type Context = ReturnType<typeof openDatabase> & { config: Config; live: LiveHub };

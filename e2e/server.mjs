/* global process, Buffer */
// Starts the built app on an empty, throwaway data folder.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.APP_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'hub-e2e-'));
process.env.WEB_DIR = 'apps/web/dist';
process.env.PORT = '18090';
process.env.HOST = '127.0.0.1';
await import('../apps/server/dist/main.js');

import { resolve } from 'node:path';
import { z } from 'zod';

const envSchema = z.object({
  APP_ENCRYPTION_KEY: z
    .string({ error: 'APP_ENCRYPTION_KEY is missing. Generate one with: openssl rand -base64 32' })
    .refine((v) => Buffer.from(v, 'base64').length === 32, 'APP_ENCRYPTION_KEY must be 32 bytes, base64 encoded'),
  DATA_DIR: z.string().default('./data'),
  PORT: z.coerce.number().int().default(8080),
  HOST: z.string().default('0.0.0.0'),
  APP_VERSION: z.string().default('dev'),
  WEB_DIR: z.string().optional(),
});

export interface Config {
  key: Buffer;
  dataDir: string;
  port: number;
  host: string;
  version: string;
  webDir: string | undefined;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const e = envSchema.parse(env);
  return {
    key: Buffer.from(e.APP_ENCRYPTION_KEY, 'base64'),
    dataDir: resolve(e.DATA_DIR),
    port: e.PORT,
    host: e.HOST,
    version: e.APP_VERSION,
    webDir: e.WEB_DIR,
  };
}

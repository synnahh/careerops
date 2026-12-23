import cors from '@fastify/cors';
import Fastify from 'fastify';
import type { Config } from './config.js';
import type { Db } from './db/types.js';
import type { SourceKeys } from './discovery.js';
import type { LlmConfig } from './drafting.js';
import { originAllowed, registerGuard } from './guard.js';
import { registerRoutes } from './routes/index.js';

export type StorageMode = 'postgres' | 'local' | 'demo';

export async function buildApp(config: Pick<Config, 'WEB_ORIGIN' | 'NODE_ENV'> & { ALLOWED_HOSTS?: string[] }, db?: Db, llm: LlmConfig = { url: 'http://127.0.0.1:11434' }, mode: StorageMode = 'postgres', keys: SourceKeys = {}) {
  const app = Fastify({
    logger: {
      level: config.NODE_ENV === 'test' ? 'silent' : 'info',
      redact: ['req.headers.authorization', 'req.headers.cookie'],
    },
  });

  registerGuard(app, { webOrigin: config.WEB_ORIGIN, extraHosts: config.ALLOWED_HOSTS });
  await app.register(cors, {
    origin: (origin, cb) => cb(null, origin !== undefined && originAllowed(origin, config.WEB_ORIGIN)),
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  });

  app.get('/health', async () => ({ status: 'ok' }));
  app.get('/meta', async () => ({ mode, draftingModel: llm.model ?? null }));
  if (db) await registerRoutes(app, db, llm, keys);

  return app;
}

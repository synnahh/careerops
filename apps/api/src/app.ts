import cors from '@fastify/cors';
import Fastify from 'fastify';
import type { Config } from './config.js';
import type { Db } from './db/types.js';
import { registerRoutes } from './routes/index.js';

export async function buildApp(config: Pick<Config, 'WEB_ORIGIN' | 'NODE_ENV'>, db?: Db) {
  const app = Fastify({
    logger: {
      level: config.NODE_ENV === 'test' ? 'silent' : 'info',
      redact: ['req.headers.authorization', 'req.headers.cookie'],
    },
  });

  await app.register(cors, {
    origin: config.WEB_ORIGIN,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  });

  app.get('/health', async () => ({ status: 'ok' }));
  if (db) await registerRoutes(app, db);

  return app;
}

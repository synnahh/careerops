import { buildApp } from './app.js';
import { loadConfig, sourceKeys } from './config.js';
import { createDb } from './db/client.js';

const config = loadConfig();
const { db } = createDb(config.DATABASE_URL);
const app = await buildApp(config, db, { url: config.OLLAMA_URL, model: config.OLLAMA_MODEL }, 'postgres', sourceKeys(config));

await app.listen({ port: config.PORT, host: config.HOST });

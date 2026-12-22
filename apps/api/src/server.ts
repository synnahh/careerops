import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { createDb } from './db/client.js';

const config = loadConfig();
const { db } = createDb(config.DATABASE_URL);
const app = await buildApp(config, db, { url: config.OLLAMA_URL, model: config.OLLAMA_MODEL });

await app.listen({ port: config.PORT, host: config.HOST });

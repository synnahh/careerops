import { z } from 'zod';
import type { SourceKeys } from './discovery.js';

// The only place process.env is read. Fails fast with a readable error.
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  // No login, so stay on this computer by default. Use 0.0.0.0 only behind something that authenticates.
  HOST: z.string().min(1).default('127.0.0.1'),
  // Extra host names the API answers to besides localhost, comma separated. Guards against DNS rebinding.
  ALLOWED_HOSTS: z
    .string()
    .default('')
    .transform((v) => v.split(',').map((h) => h.trim()).filter(Boolean)),
  DATABASE_URL: z.string().url(),
  // Optional local drafting model. Unset OLLAMA_MODEL = template drafts only.
  OLLAMA_URL: z.string().url().default('http://127.0.0.1:11434'),
  OLLAMA_MODEL: z.string().optional(),
  WEB_ORIGIN: z.string().url().default('http://localhost:5173'),
  // Optional: Australian job search. Free keys from https://developer.adzuna.com/signup
  ADZUNA_APP_ID: z.string().optional(),
  ADZUNA_APP_KEY: z.string().optional(),
});

export type Config = z.infer<typeof schema>;

/** Both halves or nothing. Blank lines in .env count as not set. */
export function sourceKeys(env: { ADZUNA_APP_ID?: string; ADZUNA_APP_KEY?: string }): SourceKeys {
  const [appId, appKey] = [env.ADZUNA_APP_ID?.trim(), env.ADZUNA_APP_KEY?.trim()];
  return appId && appKey ? { adzuna: { appId, appKey } } : {};
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((i) => i.path.join('.')).join(', ');
    // Names only: never echo values, they may be secrets.
    throw new Error(`Invalid environment configuration: ${fields}`);
  }
  return parsed.data;
}

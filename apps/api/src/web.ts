import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json',
};

/** Serves the built web app next to the API, so both run as one program. Each file gets its own fixed route, so no request can name another file. */
export function serveWeb(app: FastifyInstance, dir: string) {
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = path.join(entry.parentPath, entry.name);
    const url = `/${path.relative(dir, file).split(path.sep).join('/')}`;
    const type = TYPES[path.extname(file)];
    if (!type) continue;
    const body = readFileSync(file);
    app.get(url === '/index.html' ? '/' : url, (_req, reply) =>
      reply
        .headers({
          'Content-Type': type,
          'Cache-Control': url.startsWith('/assets/') ? 'max-age=31536000, immutable' : 'no-cache',
          'Content-Security-Policy': "frame-ancestors 'none'", // no other page may show CareerOps inside itself
          'X-Content-Type-Options': 'nosniff',
        })
        .send(body));
  }
}

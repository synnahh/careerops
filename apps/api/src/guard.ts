// CareerOps has no login (single user, see ADR), so the API must only answer the user's own browser.
// CORS alone is not enough: it stops another site reading responses, not sending requests.
//  - Host check: blocks DNS rebinding, where a hostile site points its own name at 127.0.0.1.
//  - Origin and Sec-Fetch-Site checks: block cross-site writes. A request with no body, such as
//    POST /outreach/1/approve, needs no CORS preflight, so the action would run before CORS applies.
import type { FastifyInstance } from 'fastify';

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export interface GuardOptions {
  webOrigin: string;
  extraHosts?: string[];
}

export function hostName(hostHeader: string | undefined): string | null {
  if (!hostHeader) return null;
  try {
    return new URL(`http://${hostHeader}`).hostname.toLowerCase();
  } catch {
    return null;
  }
}

// The web app's own origin, also when it is opened as 127.0.0.1 or [::1] instead of localhost.
export function originAllowed(origin: string, webOrigin: string): boolean {
  const web = new URL(webOrigin);
  let o: URL;
  try {
    o = new URL(origin);
  } catch {
    return false; // includes the opaque origin "null"
  }
  if (o.origin === web.origin) return true;
  const local = (u: URL) => LOCAL_HOSTS.includes(u.hostname);
  return local(o) && local(web) && o.protocol === web.protocol && o.port === web.port;
}

export function registerGuard(app: FastifyInstance, opts: GuardOptions) {
  // Parse configured names like Host headers, so 'careerops.lan:3000' and 'careerops.lan' both work.
  const extra = (opts.extraHosts ?? []).map(hostName).filter((h): h is string => h !== null);
  const hosts = new Set([...LOCAL_HOSTS, ...extra]);

  app.addHook('onRequest', async (req, reply) => {
    const host = hostName(req.headers.host);
    if (!host || !hosts.has(host)) {
      return reply.status(403).send({ error: 'Host not allowed' });
    }
    if (SAFE_METHODS.has(req.method)) return;
    // Current browsers send Origin on every cross-site write; Sec-Fetch-Site backs that up for any that
    // leave it out. Tools such as curl send neither and are allowed: they run as the user already.
    const origin = req.headers.origin;
    const crossSite = req.headers['sec-fetch-site'] === 'cross-site';
    const trusted = origin !== undefined && originAllowed(origin, opts.webOrigin);
    if ((origin !== undefined || crossSite) && !trusted) {
      return reply.status(403).send({ error: 'Origin not allowed' });
    }
  });
}

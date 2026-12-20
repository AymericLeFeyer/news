// Serveur HTTP : sécurité, API, fichiers statiques. Pas d'authentification pour l'interface (Pangolin ou réseau local) ;
// les routes du Journaliste (/api/agent/*) demandent le jeton Bearer NEWS_TOKEN.
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { routes, readBody, HttpError, notFound, checkAgent } from './http.ts';
import { AGENT_MAX_BYTES, PUBLIC_URL } from './config.ts';
import './routes.ts';
import './videos.ts';
import { savePodcast, streamPodcast } from './podcast.ts';

const STATIC = path.resolve(process.env.STATIC_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist'));

const SECURITY_HEADERS: Record<string, string> = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'same-origin',
  'content-security-policy': "default-src 'self'; img-src 'self' data: https://i.ytimg.com; style-src 'self' 'unsafe-inline'; font-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; script-src 'self'",
};

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2', '.woff': 'font/woff',
};

function sameOrigin(req: IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  let host: string;
  try { host = new URL(origin).host; } catch { return false; }
  if (host === req.headers.host) return true;
  try { return !!PUBLIC_URL && host === new URL(PUBLIC_URL).host; } catch { return false; }
}

function sendFile(res: ServerResponse, file: string, cache: string) {
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': cache });
  fs.createReadStream(file).pipe(res);
}
const isFile = (file: string, base: string) => file.startsWith(base + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile();

function serveFile(res: ServerResponse, pathname: string) {
  const file = path.join(STATIC, path.normalize(pathname).replace(/^(\.\.[/\\])+/, ''));
  if (pathname !== '/' && isFile(file, STATIC)) {
    return sendFile(res, file, pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
  }
  if (path.extname(pathname) || /^\/api(\/|$)/.test(pathname)) throw notFound();
  const index = path.join(STATIC, 'index.html');
  if (!fs.existsSync(index)) throw new HttpError(503, 'Interface non compilée : lance « npm run build ».');
  sendFile(res, index, 'no-cache');
}

type Send = (status: number, data: unknown, headers?: Record<string, string>) => void;

async function handle(req: IncomingMessage, res: ServerResponse, url: URL, send: Send) {
  const method = req.method || 'GET';
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
  if (url.pathname === '/healthz') return send(200, 'ok');
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && !sameOrigin(req)) throw new HttpError(403, 'Origine refusée');

  if (url.pathname.startsWith('/api/')) {
    // le Journaliste : jeton vérifié avant même de lire le corps, et corps limité à 200 Ko
    const agent = url.pathname.startsWith('/api/agent/');
    if (agent) checkAgent(req.headers);
    // le podcast du daily : un MP4 brut à l'aller, une lecture par plages au retour (hors du routeur JSON)
    if (agent && method === 'PUT' && url.pathname === '/api/agent/podcast') return send(200, await savePodcast(req));
    if (['GET', 'HEAD'].includes(method) && url.pathname === '/api/podcast/video') return streamPodcast(req, res);
    for (const r of routes) {
      if (r.method !== method) continue;
      const m = r.re.exec(url.pathname);
      if (!m) continue;
      const body = ['POST', 'PUT', 'PATCH'].includes(method) ? await readBody(req, agent ? AGENT_MAX_BYTES : undefined) : {};
      const out = await r.handler({ params: { ...m.groups }, body, query: url.searchParams, headers: req.headers });
      return send(200, out ?? { ok: true });
    }
    throw notFound();
  }
  serveFile(res, url.pathname);
}

/** Le serveur, sans l'écouter (index.ts l'écoute ; les tests aussi, sur un port libre). */
export function createServer(): http.Server {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://localhost');
    const send: Send = (status, data, headers = {}) => {
      const isStr = typeof data === 'string';
      res.writeHead(status, { 'content-type': isStr ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8', ...headers });
      res.end(isStr ? data : JSON.stringify(data));
    };
    try {
      await handle(req, res, url, send);
    } catch (e) {
      const known = e instanceof HttpError;
      if (!known) console.error(e);
      const extra: Record<string, string> = known && e.status === 401 ? { 'www-authenticate': 'Bearer' } : {};
      if (!res.headersSent) send(known ? e.status : 500, { error: known ? e.message : 'Erreur serveur' }, extra);
      else res.destroy();
    }
  });
}

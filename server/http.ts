// Briques HTTP : erreurs, routeur, lecture du corps et des champs.
import crypto from 'node:crypto';
import type { IncomingHttpHeaders, IncomingMessage } from 'node:http';
import { z } from 'zod';
import { newsToken } from './config.ts';

export class HttpError extends Error {
  status: number;
  constructor(status: number, msg: string) { super(msg); this.status = status; }
}
export const bad = (msg: string) => new HttpError(400, msg);
export const notFound = () => new HttpError(404, 'Introuvable');

export type Body = Record<string, unknown>;
export interface Ctx { params: Record<string, string>; body: Body; query: URLSearchParams; headers: IncomingHttpHeaders }
type Handler = (ctx: Ctx) => unknown;
interface Route { method: string; re: RegExp; handler: Handler }

export const routes: Route[] = [];
export const route = (method: string, pattern: string, handler: Handler): void => {
  routes.push({ method, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), handler });
};

/** Lit le corps JSON d'une requête ; au-delà de `max` octets, 413. */
export function readBody(req: IncomingMessage, max = 1e6): Promise<Body> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []; let size = 0, over = false;
    req.on('error', reject);
    // trop gros : on répond 413 tout de suite et on laisse filer le reste sans le garder (la réponse arrive bien au client)
    req.on('data', (c: Buffer) => { if (over) return; size += c.length; if (size > max) { over = true; chunks.length = 0; reject(new HttpError(413, `Corps trop gros (${Math.round(max / 1024)} Ko au plus)`)); } else chunks.push(c); });
    req.on('end', () => {
      if (over) return;
      let v: unknown;
      try { v = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {}; } catch { return reject(bad('JSON invalide')); }
      if (!isPlainObject(v)) return reject(bad('Le corps doit être un objet JSON'));
      resolve(v);
    });
  });
}

export const isPlainObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Valide une valeur avec un schéma ; une erreur devient une réponse 400 lisible. */
export function parse<S extends z.ZodType>(schema: S, value: unknown, field?: string): z.output<S> {
  const r = schema.safeParse(value);
  if (r.success) return r.data;
  const msg = r.error.issues[0]?.message || 'Valeur invalide';
  throw bad(field && msg === 'Valeur invalide' ? `Valeur invalide : ${field}` : msg);
}

type Shape = Record<string, z.ZodType>;
/**
 * Valide les champs d'un objet. En modification (`partial`), seuls les champs envoyés sont lus ;
 * en création, les champs absents prennent leur valeur par défaut.
 */
export function fields<S extends Shape>(shape: S, body: Body, partial = false): Partial<{ [K in keyof S]: z.output<S[K]> }> {
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(shape)) {
    if (partial && !(k in body)) continue;
    out[k] = parse(shape[k], body[k], k);
  }
  return out as Partial<{ [K in keyof S]: z.output<S[K]> }>;
}

const digest = (s: string) => crypto.createHash('sha256').update(s).digest();

/**
 * Routes du Journaliste : `Authorization: Bearer <NEWS_TOKEN>`, comparé à temps constant (empreintes de même longueur).
 * Sans jeton configuré (ou trop court), 503 : ces routes restent fermées.
 */
export function checkAgent(headers: IncomingHttpHeaders): void {
  const token = newsToken();
  if (!token) throw new HttpError(503, 'Routes du Journaliste fermées : NEWS_TOKEN absent ou trop court (24 caractères au moins)');
  const m = /^Bearer\s+(.+)$/i.exec(headers.authorization ?? '');
  const given = m?.[1]?.trim() ?? '';
  if (!given || !crypto.timingSafeEqual(digest(given), digest(token))) throw new HttpError(401, 'Jeton du Journaliste manquant ou invalide');
}

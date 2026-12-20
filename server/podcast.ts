// Le podcast du daily : une vidéo (MP4) où les chefs donnent leur récap à tour de rôle, faite sur le Mac par le Journaliste
// (voix Piper, animation Remotion) juste après l'édition quotidienne. On ne garde que la DERNIÈRE : chaque envoi remplace
// la précédente (fichier temporaire puis renommage, jamais de vidéo à moitié écrite).
//  - Journaliste : `PUT /api/agent/podcast` (corps = le MP4 brut, ≤ 300 Mo ; en-tête `x-podcast-meta` = JSON en base64url).
//  - Interface : `GET /api/podcast` (`{ podcast }`, la fiche ou null) et `GET /api/podcast/video` (lecture par plages : Safari l'exige).
import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { z } from 'zod';
import { DATA_DIR } from './config.ts';
import { HttpError, bad, notFound, parse, route } from './http.ts';
import type { Podcast } from '../shared/types.ts';

export const PODCAST_MAX_BYTES = 300 * 1024 * 1024;
const dir = () => DATA_DIR;
const VIDEO = () => path.join(dir(), 'podcast.mp4');
const META = () => path.join(dir(), 'podcast.json');

const META_SCHEMA = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date attendue au format AAAA-MM-JJ'),
  title: z.string().trim().min(1).max(200),
  duration: z.number().finite().min(1).max(15 * 60),
  chapters: z.array(z.object({
    t: z.number().finite().min(0),
    agent: z.string().max(60),
    name: z.string().max(80),
    text: z.string().max(400).default(''),
  })).max(40).default([]),
  cost: z.number().finite().min(0).nullable().default(null),
});

export function readPodcast(): Podcast | null {
  try {
    if (!fs.existsSync(VIDEO())) return null;
    return JSON.parse(fs.readFileSync(META(), 'utf8')) as Podcast;
  } catch { return null; }
}

/** Reçoit le MP4 du Journaliste, en flux, et remplace l'ancien. */
export async function savePodcast(req: IncomingMessage): Promise<Podcast> {
  const raw = String(req.headers['x-podcast-meta'] ?? '');
  let metaIn: unknown;
  try { metaIn = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')); } catch { throw bad('En-tête x-podcast-meta illisible (JSON en base64url)'); }
  const meta = parse(META_SCHEMA, metaIn);
  const declared = Number(req.headers['content-length'] ?? 0);
  if (declared > PODCAST_MAX_BYTES) throw new HttpError(413, 'Vidéo trop grosse (300 Mo au plus)');
  fs.mkdirSync(dir(), { recursive: true });
  const tmp = path.join(dir(), `podcast.${process.pid}.${Date.now()}.tmp`);
  const size = await new Promise<number>((resolve, reject) => {
    const out = fs.createWriteStream(tmp);
    let n = 0, failed = false;
    const fail = (e: Error) => { if (failed) return; failed = true; out.destroy(); fs.rm(tmp, { force: true }, () => reject(e)); };
    req.on('data', (c: Buffer) => {
      n += c.length;
      if (n > PODCAST_MAX_BYTES) { fail(new HttpError(413, 'Vidéo trop grosse (300 Mo au plus)')); req.resume(); }
    });
    req.on('error', fail);
    out.on('error', fail);
    out.on('finish', () => { if (!failed) resolve(n); });
    req.pipe(out);
  });
  // un MP4 commence par une boîte « ftyp » (octets 4 à 8)
  const head = Buffer.alloc(8);
  const fd = fs.openSync(tmp, 'r'); fs.readSync(fd, head, 0, 8, 0); fs.closeSync(fd);
  if (size < 1024 || head.subarray(4, 8).toString('latin1') !== 'ftyp') { fs.rmSync(tmp, { force: true }); throw bad('Ce n’est pas une vidéo MP4'); }
  const podcast: Podcast = { ...meta, size, updatedAt: new Date().toISOString() };
  fs.renameSync(tmp, VIDEO());
  fs.writeFileSync(META(), JSON.stringify(podcast));
  return podcast;
}

/** La vidéo, avec les requêtes par plages (Range) : l'iPhone ne la lit pas sans. */
export function streamPodcast(req: IncomingMessage, res: ServerResponse): void {
  if (!readPodcast()) throw notFound();
  const file = VIDEO();
  const total = fs.statSync(file).size;
  const headers = { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'cache-control': 'no-cache' };
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ''));
  if (!m || (!m[1] && !m[2])) {
    res.writeHead(200, { ...headers, 'content-length': String(total) });
    if (req.method === 'HEAD') return void res.end();
    return void fs.createReadStream(file).pipe(res);
  }
  let start = m[1] ? Number(m[1]) : Math.max(0, total - Number(m[2]));
  let end = m[1] && m[2] ? Math.min(Number(m[2]), total - 1) : total - 1;
  if (start >= total || start > end) {
    res.writeHead(416, { ...headers, 'content-range': `bytes */${total}` });
    return void res.end();
  }
  start = Math.max(0, start); end = Math.max(start, end);
  res.writeHead(206, { ...headers, 'content-range': `bytes ${start}-${end}/${total}`, 'content-length': String(end - start + 1) });
  if (req.method === 'HEAD') return void res.end();
  fs.createReadStream(file, { start, end }).pipe(res);
}

route('GET', '/api/podcast', () => ({ podcast: readPodcast() }));

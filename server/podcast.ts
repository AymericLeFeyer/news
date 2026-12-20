// Le podcast du daily : une vidéo (MP4) où les chefs donnent leur récap à tour de rôle, faite sur le Mac par le Journaliste
// (voix Piper, animation Remotion) juste après l'édition quotidienne. On ne garde que la DERNIÈRE : chaque envoi remplace
// la précédente (fichier temporaire puis renommage, jamais de vidéo à moitié écrite).
//  - Journaliste : `PUT /api/agent/podcast` (corps = le MP4 brut, ≤ 300 Mo ; en-tête `x-podcast-meta` = JSON en base64url).
//  - Retours d'Aymeric (`podcast_feedback`) : il commente la vidéo (au moment `t` de la lecture) ; le Journaliste les relit
//    tous avant le podcast suivant (`GET /api/agent/podcast/feedback`) et dit lesquels il a appliqués (`feedbackIds` de
//    la fiche envoyée). Un retour reste valable tant qu'Aymeric ne le supprime pas.
//  - Interface : `GET /api/podcast` (`{ podcast }`, la fiche ou null) et `GET /api/podcast/video` (lecture par plages : Safari l'exige).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { z } from 'zod';
import { DATA_DIR } from './config.ts';
import { db } from './db.ts';
import { HttpError, bad, notFound, parse, route } from './http.ts';
import type { Podcast, PodcastFeedback } from '../shared/types.ts';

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
  /** les retours relus pour faire cette vidéo */
  feedbackIds: z.array(z.string().max(60)).max(100).default([]),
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
  const { feedbackIds, ...rest } = meta;
  const podcast: Podcast = { ...rest, size, updatedAt: new Date().toISOString() };
  const mark = db.prepare('UPDATE podcast_feedback SET applied_in = ? WHERE id = ?');
  for (const id of feedbackIds) mark.run(meta.date, id);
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

// ── les retours d'Aymeric ──
interface FeedbackRow { id: string; podcast_date: string | null; t: number | null; text: string; applied_in: string | null; created_at: string }
const toFeedback = (r: FeedbackRow): PodcastFeedback => ({ id: r.id, podcastDate: r.podcast_date, t: r.t, text: r.text, appliedIn: r.applied_in, createdAt: r.created_at });
export const listFeedback = (limit = 100): PodcastFeedback[] =>
  (db.prepare('SELECT * FROM podcast_feedback ORDER BY created_at DESC, rowid DESC LIMIT ?').all(limit) as unknown as FeedbackRow[]).map(toFeedback);

const FEEDBACK = z.object({
  text: z.string().trim().min(2, 'Écris ton retour').max(2000, '2000 caractères au plus'),
  t: z.number().finite().min(0).max(3600).nullable().default(null),
});
route('GET', '/api/podcast/feedback', () => listFeedback());
route('POST', '/api/podcast/feedback', ({ body }) => {
  const f = parse(FEEDBACK, body);
  const row: FeedbackRow = { id: crypto.randomUUID(), podcast_date: readPodcast()?.date ?? null, t: f.t, text: f.text, applied_in: null, created_at: new Date().toISOString() };
  db.prepare('INSERT INTO podcast_feedback (id, podcast_date, t, text, applied_in, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(row.id, row.podcast_date, row.t, row.text, row.applied_in, row.created_at);
  return toFeedback(row);
});
route('DELETE', '/api/podcast/feedback/:id', ({ params }) => {
  if (!db.prepare('DELETE FROM podcast_feedback WHERE id = ?').run(params.id!).changes) throw notFound();
  return { ok: true };
});
/** Pour le Journaliste : tous les retours encore là, du plus ancien au plus récent. */
route('GET', '/api/agent/podcast/feedback', () => listFeedback(50).reverse());

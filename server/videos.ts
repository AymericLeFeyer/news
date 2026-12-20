// La veille vidéo : le Journaliste regarde des vidéos YouTube la nuit (navigateur, sans clé API) et en rend une analyse ;
// Aymeric en colle d'autres dans l'onglet « Vidéos », demande une veille tout de suite, et dit quoi éviter (créateur, type).
// Le moteur du QG lit `GET /api/agent/videos/plan` : une veille demandée ou une vidéo en attente le fait partir.
import crypto from 'node:crypto';
import { z } from 'zod';
import { db, getSettings } from './db.ts';
import { route, parse, notFound, checkAgent, HttpError } from './http.ts';
import {
  EXCLUSION_KINDS, VIDEO_SOURCES, VIDEO_STATUSES, youtubeId, youtubeUrl,
  type Exclusion, type Video, type VideoPlan, type VideoRun, type VideoSource, type VideoStatus,
} from '../shared/types.ts';

const json = <T>(s: string, fallback: T): T => { try { return JSON.parse(s) as T; } catch { return fallback; } };
const now = () => new Date().toISOString();

// ── vidéos ──
interface VideoRow { id: string; youtube_id: string; status: string; source: string; data: string; analyzed_at: string | null; created_at: string; updated_at: string }
/** Tout ce qui n'a pas sa colonne : dans `data` (JSON). */
type VideoData = Omit<Video, 'id' | 'youtubeId' | 'status' | 'source' | 'analyzedAt' | 'createdAt' | 'updatedAt'>;

const EMPTY: VideoData = {
  url: '', note: '', title: '', channel: '', channelUrl: '', publishedAt: null, duration: '', format: '', topic: '',
  stats: { views: null, likes: null, comments: null, subscribers: null },
  summary: '', analysis: '', audience: '', takeaways: [], idea: '', error: '', cost: 0,
};
function toVideo(r: VideoRow): Video {
  const d = { ...EMPTY, ...json<Partial<VideoData>>(r.data, {}) };
  return {
    ...d, stats: { ...EMPTY.stats, ...d.stats }, url: d.url || youtubeUrl(r.youtube_id),
    id: r.id, youtubeId: r.youtube_id, status: r.status as VideoStatus, source: r.source as VideoSource,
    analyzedAt: r.analyzed_at, createdAt: r.created_at, updatedAt: r.updated_at,
  };
}
const dataOf = (v: Video): VideoData => {
  const { id: _i, youtubeId: _y, status: _s, source: _o, analyzedAt: _a, createdAt: _c, updatedAt: _u, ...d } = v;
  return d;
};

/** Les plus récentes d'abord (analysées ou demandées). */
const ORDER = 'ORDER BY ifnull(analyzed_at, created_at) DESC';

export function listVideos(f: { status?: VideoStatus; limit?: number } = {}): Video[] {
  const rows = (f.status
    ? db.prepare(`SELECT * FROM videos WHERE status = ? ${ORDER} LIMIT ?`).all(f.status, f.limit ?? 60)
    : db.prepare(`SELECT * FROM videos ${ORDER} LIMIT ?`).all(f.limit ?? 60)) as unknown as VideoRow[];
  return rows.map(toVideo);
}
export function getVideo(id: string): Video | null {
  const r = db.prepare('SELECT * FROM videos WHERE id = ?').get(id) as VideoRow | undefined;
  return r ? toVideo(r) : null;
}
export function getVideoByYoutubeId(yt: string): Video | null {
  const r = db.prepare('SELECT * FROM videos WHERE youtube_id = ?').get(yt) as VideoRow | undefined;
  return r ? toVideo(r) : null;
}
function saveVideo(v: Video): Video {
  const t = now();
  if (getVideo(v.id)) {
    db.prepare('UPDATE videos SET status = ?, source = ?, data = ?, analyzed_at = ?, updated_at = ? WHERE id = ?')
      .run(v.status, v.source, JSON.stringify(dataOf(v)), v.analyzedAt, t, v.id);
  } else {
    db.prepare('INSERT INTO videos (id, youtube_id, status, source, data, analyzed_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(v.id, v.youtubeId, v.status, v.source, JSON.stringify(dataOf(v)), v.analyzedAt, t, t);
  }
  return getVideo(v.id)!;
}
const blank = (yt: string, source: VideoSource): Video => ({
  ...structuredClone(EMPTY), url: youtubeUrl(yt), id: crypto.randomUUID(), youtubeId: yt, status: 'pending', source,
  analyzedAt: null, createdAt: '', updatedAt: '',
});

// ── exclusions ──
interface ExclusionRow { id: string; kind: string; value: string; from_video: string | null; created_at: string }
const toExclusion = (r: ExclusionRow): Exclusion => ({ id: r.id, kind: r.kind as Exclusion['kind'], value: r.value, fromVideo: r.from_video, createdAt: r.created_at });
export const listExclusions = (): Exclusion[] =>
  (db.prepare('SELECT * FROM video_exclusions ORDER BY created_at DESC').all() as unknown as ExclusionRow[]).map(toExclusion);
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
/** La chaîne est-elle à éviter ? (même nom, sans casse ni accents, ou même adresse de chaîne) */
const channelExcluded = (channel: string, channelUrl: string) => listExclusions().some((e) =>
  e.kind === 'channel' && (norm(e.value) === norm(channel) || (!!channelUrl && norm(e.value) === norm(channelUrl))));

// ── la dernière veille ──
const IDLE: VideoRun = { status: 'idle', requestedAt: null, startedAt: null, finishedAt: null, trigger: null, count: 0, cost: 0, note: '' };
export function getRun(): VideoRun {
  const r = db.prepare('SELECT data FROM video_run WHERE id = 1').get() as { data: string } | undefined;
  return r ? { ...IDLE, ...json<Partial<VideoRun>>(r.data, {}) } : { ...IDLE };
}
function saveRun(run: VideoRun): VideoRun {
  db.prepare('INSERT INTO video_run (id, data) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data').run(JSON.stringify(run));
  return getRun();
}

export function plan(): VideoPlan {
  const run = getRun();
  const done = db.prepare(`SELECT youtube_id FROM videos WHERE status != 'pending' ${ORDER} LIMIT 500`).all() as { youtube_id: string }[];
  return {
    settings: getSettings().videos,
    exclusions: listExclusions(),
    requests: (db.prepare(`SELECT * FROM videos WHERE status = 'pending' ORDER BY created_at LIMIT 20`).all() as unknown as VideoRow[]).map(toVideo),
    seen: done.map((r) => r.youtube_id),
    recent: listVideos({ status: 'done', limit: 15 }).map(({ youtubeId, title, channel, format, topic, takeaways, idea, summary, stats, analyzedAt }) => ({ youtubeId, title, channel, format, topic, takeaways, idea, summary, stats, analyzedAt })),
    run,
    runRequested: run.status === 'requested',
  };
}

// ── interface ──
const TEXT = (max: number) => z.string().trim().max(max);
const STATUS = z.enum(VIDEO_STATUSES, 'Statut attendu : pending, done ou failed');

/** `?status=&limit=` : les vidéos, sans l'analyse complète (au clic : `GET /api/videos/:id`). */
route('GET', '/api/videos', ({ query }) => listVideos({
  status: parse(STATUS.optional(), query.get('status') || undefined, 'status'),
  limit: parse(z.coerce.number().int().min(1).max(500, 'limit : 500 au plus').default(60), query.get('limit') || undefined, 'limit'),
}).map(({ analysis: _a, ...v }) => v));

/** La dernière veille (et si une est demandée). */
route('GET', '/api/videos/run', () => getRun());
/** « Lancer la veille maintenant » : le moteur du QG la prend dans les minutes qui suivent. */
route('POST', '/api/videos/run', () => {
  const run = getRun();
  // une veille « en cours » depuis plus de 3 h est restée coincée (moteur arrêté) : on peut en demander une autre
  const stale = run.status === 'running' && (!run.startedAt || Date.now() - Date.parse(run.startedAt) > 3 * 3600_000);
  if (run.status === 'running' && !stale) throw new HttpError(409, 'Une veille est déjà en cours');
  if (run.status === 'requested') return run;
  return saveRun({ ...run, status: 'requested', requestedAt: now() });
});
/** Annule une veille demandée qui n'a pas encore commencé. */
route('DELETE', '/api/videos/run', () => {
  const run = getRun();
  if (run.status !== 'requested') return run;
  return saveRun({ ...run, status: run.finishedAt ? 'done' : 'idle', requestedAt: null });
});

route('GET', '/api/videos/exclusions', () => listExclusions());
const EXCLUSION = z.object({
  kind: z.enum(EXCLUSION_KINDS, 'Type attendu : channel (créateur) ou topic (type de vidéo)'),
  value: TEXT(200).min(1, 'Dis quoi éviter'),
  fromVideo: z.string().max(60).nullable().default(null),
});
/** « Éviter ce créateur » / « Éviter ce type de vidéo » : respecté par le Journaliste dès la nuit suivante. */
route('POST', '/api/videos/exclusions', ({ body }) => {
  const e = parse(EXCLUSION, body);
  const same = listExclusions().find((x) => x.kind === e.kind && norm(x.value) === norm(e.value));
  if (same) return { exclusion: same, created: false };
  const id = crypto.randomUUID();
  db.prepare('INSERT INTO video_exclusions (id, kind, value, from_video, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(id, e.kind, e.value, e.fromVideo && getVideo(e.fromVideo) ? e.fromVideo : null, now());
  return { exclusion: listExclusions().find((x) => x.id === id)!, created: true };
});
route('DELETE', '/api/videos/exclusions/:id', ({ params }) => {
  if (db.prepare('DELETE FROM video_exclusions WHERE id = ?').run(params.id!).changes === 0) throw notFound();
  return { ok: true };
});

/** Aymeric colle une vidéo : elle attend le Journaliste (analysée dans les minutes qui suivent). Déjà analysée : rendue telle quelle. */
route('POST', '/api/videos', ({ body }) => {
  const b = parse(z.object({ url: TEXT(2000).min(1, 'Colle l’adresse d’une vidéo YouTube'), note: TEXT(1000).default('') }), body);
  const yt = youtubeId(b.url);
  if (!yt) throw new HttpError(400, 'Adresse YouTube non reconnue (youtube.com/watch?v=…, youtu.be/…, /shorts/…)');
  const existing = getVideoByYoutubeId(yt);
  if (existing?.status === 'done' || existing?.status === 'pending') return { video: existing, created: false };
  // nouvelle, ou une analyse ratée qu'on redemande
  const v = existing ?? blank(yt, 'manual');
  return { video: saveVideo({ ...v, status: 'pending', source: 'manual', note: b.note, error: '' }), created: true };
});

route('GET', '/api/videos/:id', ({ params }) => getVideo(params.id!) ?? (() => { throw notFound(); })());
route('DELETE', '/api/videos/:id', ({ params }) => {
  if (db.prepare('DELETE FROM videos WHERE id = ?').run(params.id!).changes === 0) throw notFound();
  return { ok: true };
});

// ── le Journaliste ──
/** Ce qu'il lit avant sa veille : réglages, exclusions, vidéos demandées, déjà vues, ses dernières analyses, veille demandée. */
route('GET', '/api/agent/videos/plan', ({ headers }) => { checkAgent(headers); return plan(); });

/** Il note le début et la fin de sa veille (une veille demandée est prise dès qu'elle commence). */
route('POST', '/api/agent/videos/run', ({ headers, body }) => {
  checkAgent(headers);
  const b = parse(z.object({
    status: z.enum(['running', 'done', 'failed'], 'status attendu : running, done ou failed'),
    trigger: z.enum(['night', 'manual', 'request'], 'trigger attendu : night, manual ou request').default('night'),
    count: z.coerce.number().int().min(0).max(100).default(0),
    cost: z.coerce.number().finite().min(0).max(1000).default(0),
    note: TEXT(1000).default(''),
  }), body);
  const run = getRun();
  if (b.status === 'running') {
    return saveRun({ ...run, status: 'running', trigger: b.trigger, requestedAt: null, startedAt: now(), finishedAt: null, count: 0, cost: 0, note: b.note });
  }
  return saveRun({ ...run, status: b.status, trigger: b.trigger, finishedAt: now(), count: b.count, cost: b.cost, note: b.note,
    // une demande arrivée pendant la veille reste due
    ...(run.status === 'requested' ? { status: 'requested' as const } : {}) });
});

const COUNT = z.preprocess((v) => (typeof v === 'string' ? (v.trim() === '' ? null : Number(v.replace(/[\s\u00a0\u202f.,]/g, ''))) : v),
  z.number().int().min(0).nullable()).default(null);
const ANALYSIS = z.object({
  url: TEXT(2000).min(1, 'Donne l’adresse de la vidéo (url)'),
  status: z.enum(['done', 'failed'], 'status attendu : done ou failed').default('done'),
  source: z.enum(VIDEO_SOURCES, 'source attendue : auto ou manual').default('auto'),
  title: TEXT(300).default(''),
  channel: TEXT(200).default(''),
  channelUrl: z.union([z.literal(''), z.url({ protocol: /^https?$/ }).max(2000)]).default(''),
  publishedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'publishedAt attendu au format AAAA-MM-JJ').nullable().default(null),
  duration: TEXT(20).default(''),
  format: TEXT(80).default(''),
  topic: TEXT(120).default(''),
  stats: z.object({ views: COUNT, likes: COUNT, comments: COUNT, subscribers: COUNT }).default({ views: null, likes: null, comments: null, subscribers: null }),
  summary: TEXT(1500).default(''),
  analysis: z.string().max(60_000, 'Analyse trop longue (60 000 caractères au plus)').default(''),
  audience: TEXT(4000).default(''),
  takeaways: z.array(TEXT(400).min(1)).max(12).default([]),
  idea: TEXT(1500).default(''),
  error: TEXT(1000).default(''),
  cost: z.coerce.number().finite().min(0).max(1000).default(0),
}).superRefine((v, ctx) => {
  if (v.status === 'done' && !v.title) ctx.addIssue({ code: 'custom', message: 'Une analyse dit le titre de la vidéo (title)' });
  if (v.status === 'done' && !v.summary) ctx.addIssue({ code: 'custom', message: 'Une analyse a un bref bilan (summary)' });
  if (v.status === 'failed' && !v.error) ctx.addIssue({ code: 'custom', message: 'Une analyse ratée dit pourquoi (error)' });
});

/** Publie l'analyse d'une vidéo (une par id YouTube : la renvoyer la remplace). Un créateur à éviter est refusé (409). */
route('POST', '/api/agent/videos', ({ headers, body }) => {
  checkAgent(headers);
  const a = parse(ANALYSIS, body);
  const yt = youtubeId(a.url);
  if (!yt) throw new HttpError(400, 'Adresse YouTube non reconnue');
  const existing = getVideoByYoutubeId(yt);
  // une vidéo demandée par Aymeric reste « manual » ; sinon, une chaîne à éviter ne passe pas
  // un échec ne remplace pas une analyse réussie
  if (existing?.status === 'done' && a.status === 'failed') throw new HttpError(409, 'Cette vidéo est déjà analysée : un échec ne remplace pas son analyse');
  const source: VideoSource = existing?.source === 'manual' ? 'manual' : a.source;
  if (source === 'auto' && channelExcluded(a.channel, a.channelUrl)) {
    throw new HttpError(409, `Créateur à éviter : « ${a.channel} » est dans la liste d’exclusion`);
  }
  const { status, source: _s, url: _u, ...rest } = a;
  const v = existing ?? blank(yt, source);
  const video = saveVideo({ ...v, ...rest, url: youtubeUrl(yt), status, source, analyzedAt: now() });
  return { video, replaced: !!existing };
});

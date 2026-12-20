// La base SQLite : les éditions et les réglages. Migrations à la suite, jamais modifiées une fois publiées.
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { DB_FILE } from './config.ts';
import { DEFAULT_SETTINGS, DEFAULT_VIDEO_SETTINGS } from './seed.ts';
import type { Action, Day, Edition, EditionKind, EditionSummary, Interview, Settings } from '../shared/types.ts';

export const db = new DatabaseSync(DB_FILE);
db.exec('PRAGMA journal_mode = WAL;');

const MIGRATIONS = [
  `CREATE TABLE editions (
     id TEXT PRIMARY KEY, date TEXT NOT NULL, kind TEXT NOT NULL, theme TEXT, title TEXT NOT NULL,
     summary TEXT NOT NULL DEFAULT '', body TEXT NOT NULL DEFAULT '',
     interviews TEXT NOT NULL DEFAULT '[]', kpis TEXT NOT NULL DEFAULT '[]', sources TEXT NOT NULL DEFAULT '[]',
     cost REAL NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
   );
   -- une seule édition par (jour, type, sujet) : un nouvel envoi remplace l'ancien
   CREATE UNIQUE INDEX idx_editions_key ON editions (date, kind, ifnull(theme, ''));
   CREATE TABLE settings (id INTEGER PRIMARY KEY CHECK (id = 1), data TEXT NOT NULL, updated_at TEXT NOT NULL);`,
  // ce qui mérite une tâche dans Projets
  `ALTER TABLE editions ADD COLUMN actions TEXT NOT NULL DEFAULT '[]';`,
  // la veille vidéo (server/videos.ts) : les vidéos vues (une par id YouTube), ce qu'il faut éviter, la dernière veille
  `CREATE TABLE videos (
     id TEXT PRIMARY KEY, youtube_id TEXT NOT NULL UNIQUE, status TEXT NOT NULL, source TEXT NOT NULL, data TEXT NOT NULL,
     analyzed_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
   );
   CREATE INDEX idx_videos_order ON videos (ifnull(analyzed_at, created_at) DESC);
   CREATE TABLE video_exclusions (id TEXT PRIMARY KEY, kind TEXT NOT NULL, value TEXT NOT NULL, from_video TEXT, created_at TEXT NOT NULL);
   CREATE UNIQUE INDEX idx_video_exclusions_key ON video_exclusions (kind, lower(value));
   CREATE TABLE video_run (id INTEGER PRIMARY KEY CHECK (id = 1), data TEXT NOT NULL);`,
  // les retours d'Aymeric sur le podcast du daily (server/podcast.ts) : relus par le Journaliste avant chaque podcast
  `CREATE TABLE podcast_feedback (
     id TEXT PRIMARY KEY, podcast_date TEXT, t REAL, text TEXT NOT NULL, applied_in TEXT, created_at TEXT NOT NULL
   );`,
];
const version = (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
for (let v = version; v < MIGRATIONS.length; v++) {
  db.exec('BEGIN');
  try { db.exec(MIGRATIONS[v]!); db.exec(`PRAGMA user_version = ${v + 1}`); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
}

// ── éditions ──
interface EditionRow {
  id: string; date: string; kind: string; theme: string | null; title: string; summary: string; body?: string;
  interviews: string; kpis: string; sources: string; actions: string; cost: number; created_at: string; updated_at: string;
}
const json = <T>(s: string, fallback: T): T => { try { return JSON.parse(s) as T; } catch { return fallback; } };
function toSummary(r: EditionRow): EditionSummary {
  return {
    id: r.id, date: r.date, kind: r.kind as EditionKind, theme: r.theme, title: r.title, summary: r.summary,
    interviews: json<Interview[]>(r.interviews, []).map((i) => ({ ...i, summary: i.summary ?? '' })), kpis: json(r.kpis, []), sources: json(r.sources, []), actions: json(r.actions, []), cost: r.cost,
    createdAt: r.created_at, updatedAt: r.updated_at,
  };
}
const toEdition = (r: EditionRow): Edition => ({ ...toSummary(r), body: r.body ?? '' });

/** Ordre d'affichage : le plus récent d'abord, la quotidienne avant les dossiers d'un même jour. */
const ORDER = `ORDER BY date DESC, kind = 'theme', theme, created_at`;
const LIST_COLS = 'id, date, kind, theme, title, summary, interviews, kpis, sources, actions, cost, created_at, updated_at';

export interface EditionFilter { kind?: EditionKind; theme?: string; before?: string; limit?: number }
function where(f: EditionFilter): { sql: string; params: string[] } {
  const w: string[] = []; const params: string[] = [];
  if (f.kind) { w.push('kind = ?'); params.push(f.kind); }
  if (f.theme) { w.push('theme = ?'); params.push(f.theme); }
  if (f.before) { w.push('date < ?'); params.push(f.before); }
  return { sql: w.length ? 'WHERE ' + w.join(' AND ') : '', params };
}

/** Les éditions, sans leur corps (listes, archives). */
export function listEditions(f: EditionFilter = {}): EditionSummary[] {
  const { sql, params } = where(f);
  const rows = db.prepare(`SELECT ${LIST_COLS} FROM editions ${sql} ${ORDER} LIMIT ?`).all(...params, f.limit ?? 30) as unknown as EditionRow[];
  return rows.map(toSummary);
}
/** Les éditions complètes (corps compris) : ce que relit le Journaliste. */
export function listFullEditions(f: EditionFilter = {}): Edition[] {
  const { sql, params } = where(f);
  const rows = db.prepare(`SELECT * FROM editions ${sql} ${ORDER} LIMIT ?`).all(...params, f.limit ?? 7) as unknown as EditionRow[];
  return rows.map(toEdition);
}

export function getEdition(id: string): Edition | null {
  const r = db.prepare('SELECT * FROM editions WHERE id = ?').get(id) as EditionRow | undefined;
  return r ? toEdition(r) : null;
}

export type EditionInput = Omit<Edition, 'id' | 'createdAt' | 'updatedAt'>;

/** Les mêmes (projet, titre) : l'élément d'avant et celui qu'on republie sont le même. */
const sameAction = (a: Pick<Action, 'project' | 'title'>, b: Pick<Action, 'project' | 'title'>) =>
  a.project === b.project && a.title.trim().toLowerCase() === b.title.trim().toLowerCase();

/**
 * Enregistre une édition ; s'il y en a déjà une pour ce (jour, type, sujet), elle est remplacée (même id).
 * Une action déjà passée en tâche garde sa tâche (même projet, même titre) : pas de doublon dans Projets.
 */
export function upsertEdition(e: EditionInput): { edition: Edition; replaced: boolean } {
  const now = new Date().toISOString();
  const existing = db.prepare("SELECT id FROM editions WHERE date = ? AND kind = ? AND ifnull(theme, '') = ?")
    .get(e.date, e.kind, e.theme ?? '') as { id: string } | undefined;
  const before = existing ? getEdition(existing.id)!.actions : [];
  const actions = e.actions.map((a) => ({ ...a, taskId: a.taskId ?? before.find((b) => b.taskId && sameAction(a, b))?.taskId ?? null }));
  const cols = [e.title, e.summary, e.body, JSON.stringify(e.interviews), JSON.stringify(e.kpis), JSON.stringify(e.sources), JSON.stringify(actions), e.cost];
  if (existing) {
    db.prepare('UPDATE editions SET title = ?, summary = ?, body = ?, interviews = ?, kpis = ?, sources = ?, actions = ?, cost = ?, updated_at = ? WHERE id = ?')
      .run(...cols, now, existing.id);
    return { edition: getEdition(existing.id)!, replaced: true };
  }
  const id = crypto.randomUUID();
  db.prepare(`INSERT INTO editions (id, date, kind, theme, title, summary, body, interviews, kpis, sources, actions, cost, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, e.date, e.kind, e.theme, ...cols, now, now);
  return { edition: getEdition(id)!, replaced: false };
}

/** Note la tâche créée dans Projets pour l'action n° `index` d'une édition. */
export function setActionTask(id: string, index: number, taskId: string): Edition {
  const e = getEdition(id)!;
  const actions = e.actions.map((a, i) => (i === index ? { ...a, taskId } : a));
  db.prepare('UPDATE editions SET actions = ? WHERE id = ?').run(JSON.stringify(actions), id);
  return getEdition(id)!;
}

export function deleteEdition(id: string): boolean {
  return db.prepare('DELETE FROM editions WHERE id = ?').run(id).changes > 0;
}

/** Un jour : sa quotidienne, ses dossiers, et les jours voisins qui ont une édition. Sans date : le jour le plus récent. */
export function getDay(date?: string): Day {
  const d = date ?? (db.prepare('SELECT MAX(date) AS d FROM editions').get() as { d: string | null }).d;
  if (!d) return { date: null, daily: null, theme: null, themes: [], prev: null, next: null };
  const rows = (db.prepare(`SELECT * FROM editions WHERE date = ? ${ORDER}`).all(d) as unknown as EditionRow[]).map(toEdition);
  const themes = rows.filter((e) => e.kind === 'theme');
  const prev = (db.prepare('SELECT MAX(date) AS d FROM editions WHERE date < ?').get(d) as { d: string | null }).d;
  const next = (db.prepare('SELECT MIN(date) AS d FROM editions WHERE date > ?').get(d) as { d: string | null }).d;
  return { date: d, daily: rows.find((e) => e.kind === 'daily') ?? null, theme: themes[0] ?? null, themes, prev, next };
}

// ── réglages (une seule ligne, en JSON) ──
export function getSettings(): Settings {
  const r = db.prepare('SELECT data FROM settings WHERE id = 1').get() as { data: string } | undefined;
  const s = r ? json(r.data, DEFAULT_SETTINGS) : structuredClone(DEFAULT_SETTINGS);
  // réglages enregistrés avant la veille vidéo : ses valeurs par défaut
  return { ...s, videos: { ...DEFAULT_VIDEO_SETTINGS, ...s.videos } };
}
export function saveSettings(s: Settings): Settings {
  db.prepare(`INSERT INTO settings (id, data, updated_at) VALUES (1, ?, ?)
    ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`).run(JSON.stringify(s), new Date().toISOString());
  return getSettings();
}

// premier démarrage : les sujets par défaut
if (!db.prepare('SELECT 1 FROM settings WHERE id = 1').get()) saveSettings(DEFAULT_SETTINGS);

// L'API : éditions et réglages pour l'interface, et les routes du Journaliste (/api/agent/*, jeton Bearer).
import { z } from 'zod';
import { route, parse, notFound, checkAgent, HttpError } from './http.ts';
import { deleteEdition, getDay, getEdition, getSettings, listEditions, listFullEditions, saveSettings, setActionTask, upsertEdition } from './db.ts';
import { createTask, taskUrl } from './projets.ts';
import { team } from './qg.ts';
import { DEFAULT_VIDEO_SETTINGS } from './seed.ts';
import { DEFAULT_STORY, EDITION_KINDS, THEME_KINDS, WEEKDAYS, today, weekdayOf, type Settings } from '../shared/types.ts';

const SLUG = z.string().regex(/^[a-z0-9-]+$/, 'Identifiant attendu en minuscules, chiffres et tirets').max(40);
const TEXT = (max: number) => z.string().trim().max(max);
const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date attendue au format AAAA-MM-JJ')
  .refine((s) => { const d = new Date(`${s}T00:00:00Z`); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s; }, 'Date inexistante');

// ── réglages ──
const THEME = z.object({
  id: SLUG.min(1, 'Chaque sujet a un identifiant'),
  label: TEXT(80).min(1, 'Chaque sujet a un libellé'),
  kind: z.enum(THEME_KINDS, 'Type de sujet attendu : qg, agent, veille ou maison'),
  brief: TEXT(4000).default(''),
  agent: SLUG.optional().nullable(),
}).transform(({ agent, ...t }) => (t.kind === 'agent' && agent ? { ...t, agent } : t))
  .refine((t) => t.kind !== 'agent' || 'agent' in t, 'Un sujet « rapport d’un agent » dit quel agent interroger');

export const SETTINGS = z.object({
  hour: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Heure attendue au format HH:MM'),
  schedule: z.object(Object.fromEntries(WEEKDAYS.map((d) => [d, SLUG.nullable().default(null)])) as Record<(typeof WEEKDAYS)[number], z.ZodDefault<z.ZodNullable<typeof SLUG>>>),
  themes: z.array(THEME).max(50, '50 sujets au plus'),
  videos: z.object({
    hour: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Heure de la veille vidéo attendue au format HH:MM'),
    perNight: z.coerce.number().int().min(1, 'Au moins 1 vidéo par nuit').max(10, '10 vidéos par nuit au plus'),
    maxCost: z.coerce.number().finite().min(0.1, 'Plafond de la veille vidéo : 0,10 $ au moins').max(20, 'Plafond de la veille vidéo : 20 $ au plus'),
    topics: z.array(TEXT(120).min(1)).max(20, '20 thèmes au plus').transform((t) => [...new Set(t)]),
  }).default(DEFAULT_VIDEO_SETTINGS),
}).superRefine((s, ctx) => {
  const ids = new Set<string>();
  for (const t of s.themes) {
    if (ids.has(t.id)) ctx.addIssue({ code: 'custom', message: `Deux sujets ont l’identifiant « ${t.id} »` });
    ids.add(t.id);
  }
  for (const d of WEEKDAYS) {
    const id = s.schedule[d];
    if (id && !ids.has(id)) ctx.addIssue({ code: 'custom', message: `Le planning (${d}) pointe vers un sujet qui n’existe pas : « ${id} »` });
  }
});

route('GET', '/api/settings', () => getSettings());
/** Les agents du QG (nom, couleur, tenue) : leur tête dans « Paroles d'agents ». */
route('GET', '/api/team', () => team());
route('PUT', '/api/settings', ({ body }) => saveSettings(parse(SETTINGS, body) as Settings));

// ── éditions (interface) ──
const LIST = {
  kind: z.enum(EDITION_KINDS, 'Type attendu : daily ou theme').optional(),
  theme: SLUG.optional(),
  before: DATE.optional(),
};
const q = (query: URLSearchParams, k: string) => query.get(k) || undefined;
const filter = (query: URLSearchParams, max: number, def: number) => ({
  kind: parse(LIST.kind, q(query, 'kind'), 'kind'),
  theme: parse(LIST.theme, q(query, 'theme'), 'theme'),
  before: parse(LIST.before, q(query, 'before'), 'before'),
  limit: parse(z.coerce.number().int().min(1).max(max, `limit : ${max} au plus`).default(def), q(query, 'limit'), 'limit'),
});

/** `?kind=daily|theme&theme=<sujet>&before=AAAA-MM-JJ&limit=` : la liste, sans les corps. */
route('GET', '/api/editions', ({ query }) => listEditions(filter(query, 500, 30)));
/** Le jour le plus récent : sa quotidienne et son dossier. */
route('GET', '/api/editions/latest', () => getDay());
/** Un jour donné (navigation jour précédent / suivant). */
route('GET', '/api/editions/day/:date', ({ params }) => getDay(parse(DATE, params.date, 'date')));
route('GET', '/api/editions/:id', ({ params }) => getEdition(params.id!) ?? (() => { throw notFound(); })());

/** Les actions en cours de création : un double clic ne crée pas deux tâches. */
const creating = new Set<string>();

/** « Ajouter une tâche » : l'action n° `i` de l'édition devient une tâche dans Projets (une seule fois). */
route('POST', '/api/editions/:id/actions/:i/task', async ({ params }) => {
  const e = getEdition(params.id!);
  if (!e) throw notFound();
  const i = parse(z.coerce.number().int().min(0), params.i, 'i');
  const a = e.actions[i];
  if (!a) throw notFound();
  if (a.taskId) return { edition: e, taskId: a.taskId, url: taskUrl(a.project, a.taskId), created: false };
  const key = `${e.id}:${i}`;
  if (creating.has(key)) throw new HttpError(409, 'La tâche est déjà en cours de création');
  creating.add(key);
  try {
    const taskId = await createTask(e, a);
    return { edition: setActionTask(e.id, i, taskId), taskId, url: taskUrl(a.project, taskId), created: true };
  } finally {
    creating.delete(key);
  }
});
route('DELETE', '/api/editions/:id', ({ params }) => { if (!deleteEdition(params.id!)) throw notFound(); return { ok: true }; });

// ── le Journaliste ──
const EDITION = z.object({
  date: DATE,
  kind: z.enum(EDITION_KINDS, 'kind attendu : daily ou theme'),
  theme: SLUG.nullable().default(null),
  title: TEXT(200).min(1, 'Donne un titre'),
  summary: TEXT(1500).default(''),
  body: z.string().max(200_000, 'Corps trop long (200 000 caractères au plus)').default(''),
  interviews: z.array(z.object({ agent: SLUG, name: TEXT(80).min(1), summary: TEXT(400).default(''), text: TEXT(8000).min(1) })).max(30).default([]),
  kpis: z.array(z.object({
    label: TEXT(60).min(1),
    value: z.union([z.string().trim().max(40), z.number().finite().transform(String)]),
    hint: TEXT(300).optional(),
  })).max(16).default([]),
  sources: z.array(z.object({ title: TEXT(300).min(1), url: z.url({ protocol: /^https?$/ }).max(2000) })).max(60).default([]),
  // ce qui mérite une tâche : à quel projet de Projets (son id) et dans quelle story la ranger
  actions: z.array(z.object({
    title: TEXT(300).min(1, 'Chaque action a un titre'),
    detail: TEXT(4000).default(''),
    project: z.string().regex(/^[a-z0-9-]+$/, 'Projet attendu : son id dans Projets (minuscules, chiffres, tirets)').max(80),
    story: TEXT(300).default('').transform((t) => t || DEFAULT_STORY),
  }).transform((a) => ({ ...a, taskId: null }))).max(20).default([]),
  cost: z.number().finite().min(0).max(1000).default(0),
}).superRefine((e, ctx) => {
  if (e.kind === 'theme' && !e.theme) ctx.addIssue({ code: 'custom', message: 'Un dossier (kind « theme ») dit son sujet (theme)' });
  if (e.kind === 'daily' && e.theme) ctx.addIssue({ code: 'custom', message: 'Une quotidienne n’a pas de sujet (theme: null)' });
});

/** Les réglages, et ce qui est prévu aujourd'hui (date du serveur, Europe/Paris). */
route('GET', '/api/agent/settings', ({ headers }) => {
  checkAgent(headers);
  const s = getSettings();
  const date = today(), weekday = weekdayOf(date);
  const id = s.schedule[weekday];
  return { ...s, today: { date, weekday, theme: s.themes.find((t) => t.id === id) ?? null } };
});

/** Les dernières éditions, corps compris : `?limit=` (7 par défaut, 30 au plus), `kind`, `theme`, `before`. */
route('GET', '/api/agent/editions', ({ headers, query }) => {
  checkAgent(headers);
  return listFullEditions(filter(query, 30, 7));
});

/** Publie une édition ; une édition du même (jour, type, sujet) est remplacée. */
route('POST', '/api/agent/editions', ({ headers, body }) => {
  checkAgent(headers);
  const e = parse(EDITION, body);
  return upsertEdition({ ...e, kpis: e.kpis.map(({ hint, ...k }) => (hint ? { ...k, hint } : k)) });
});

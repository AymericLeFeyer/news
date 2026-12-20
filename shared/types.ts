// Le modèle, partagé entre le serveur et l'interface.

/** Une édition quotidienne (le journal du jour) ou un dossier (le sujet approfondi du jour). */
export const EDITION_KINDS = ['daily', 'theme'] as const;
export type EditionKind = (typeof EDITION_KINDS)[number];

/** La parole d'un agent du QG, recueillie par le Journaliste. */
export interface Interview {
  /** id de l'agent (« coach », « developpeur »…) */
  agent: string;
  /** son nom affiché */
  name: string;
  /** le résumé du Journaliste : 1 ou 2 phrases, le fait marquant, le chiffre ou le point à retenir ('' si absent) */
  summary: string;
  /** l'interview complète */
  text: string;
}

/** La tenue d'un agent du QG (copie du type `Look` de ~/Git/qg-aylabs/shared/types.ts). */
export interface Look {
  hat?: { kind: 'casquette' | 'casquette-envers' | 'bonnet' | 'chapeau' | 'beret' | 'couronne' | 'casque-audio'; color: string };
  glasses?: { kind: 'rondes' | 'carrees' | 'soleil'; color: string };
  shirt?: { color: string; motif?: 'uni' | 'rayures' | 'logo' | 'eclair' | 'coeur'; motifColor?: string };
  neck?: { kind: 'cravate' | 'noeud-pap' | 'echarpe' | 'collier'; color: string };
  shoes?: string;
  ring?: string;
  antenna?: string;
}

/** Un agent du QG tel que News le dessine : lu dans `GET /api/team` du QG. */
export interface TeamAgent {
  id: string;
  name: string;
  color: string;
  look?: Look;
}

/** Un chiffre clé de l'édition. */
export interface Kpi {
  label: string;
  value: string;
  hint?: string;
}

/**
 * Un élément de l'édition qui appelle une action (un souci relevé, une idée, une mise à jour à faire…) : le Journaliste
 * dit à quel projet de Projets il se rattache ; un bouton crée la tâche, rangée dans une story.
 */
export interface Action {
  /** le titre de la tâche */
  title: string;
  /** ce qu'il faut faire et pourquoi (description de la tâche) */
  detail: string;
  /** id du projet dans Projets (« qg-aylabs », « news »…) */
  project: string;
  /** titre de la story où ranger la tâche : reprise si elle existe, créée sinon */
  story: string;
  /** id de la tâche une fois créée dans Projets */
  taskId: string | null;
}

/** Story par défaut des tâches venues de News. */
export const DEFAULT_STORY = 'Depuis News';

export interface Source {
  title: string;
  url: string;
}

export interface Edition {
  id: string;
  /** AAAA-MM-JJ : le jour couvert, qui est aussi la date de parution */
  date: string;
  kind: EditionKind;
  /** id du sujet (dossiers seulement) */
  theme: string | null;
  title: string;
  /** 2 ou 3 phrases */
  summary: string;
  /** markdown */
  body: string;
  interviews: Interview[];
  kpis: Kpi[];
  sources: Source[];
  /** ce qui mérite une tâche dans Projets */
  actions: Action[];
  /** ce qu'a coûté l'édition, en $ */
  cost: number;
  createdAt: string;
  updatedAt: string;
}

/** Une édition dans une liste : tout sauf le corps. */
export type EditionSummary = Omit<Edition, 'body'>;

/** Ce qu'on montre pour un jour : sa quotidienne, ses dossiers, et les jours voisins qui ont une édition. */
export interface Day {
  date: string | null;
  daily: Edition | null;
  /** le premier dossier du jour */
  theme: Edition | null;
  themes: Edition[];
  prev: string | null;
  next: string | null;
}

// ── réglages ──
export const WEEKDAYS = ['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'] as const;
export type Weekday = (typeof WEEKDAYS)[number];
export const WEEKDAY_LABEL: Record<Weekday, string> = { lun: 'Lundi', mar: 'Mardi', mer: 'Mercredi', jeu: 'Jeudi', ven: 'Vendredi', sam: 'Samedi', dim: 'Dimanche' };

/** Ce que le Journaliste fait pour un sujet. */
export const THEME_KINDS = ['qg', 'agent', 'veille', 'maison'] as const;
export type ThemeKind = (typeof THEME_KINDS)[number];
export const THEME_KIND_LABEL: Record<ThemeKind, string> = {
  qg: 'Bilan du QG',
  agent: 'Rapport d’un agent',
  veille: 'Veille web',
  maison: 'Bilan de la maison',
};
export const THEME_KIND_HINT: Record<ThemeKind, string> = {
  qg: 'Le bilan de la semaine de l’équipe du QG',
  agent: 'Un rapport approfondi demandé à un agent du QG',
  veille: 'Une recherche web du Journaliste',
  maison: 'Le grand bilan Home Assistant : batteries, appareils hors ligne, ce qu’il faut changer',
};

export interface Theme {
  /** [a-z0-9-]+ */
  id: string;
  label: string;
  kind: ThemeKind;
  /** ce que le Journaliste doit creuser */
  brief: string;
  /** id de l'agent interrogé (type « agent » seulement) */
  agent?: string;
}

export interface Settings {
  /** heure de parution, HH:MM */
  hour: string;
  /** le sujet approfondi de chaque jour (id de sujet), ou rien */
  schedule: Record<Weekday, string | null>;
  themes: Theme[];
  /** la veille vidéo de la nuit */
  videos: VideoSettings;
}

/** Jour de la semaine d'une date AAAA-MM-JJ. */
export function weekdayOf(date: string): Weekday {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return WEEKDAYS[(new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7]!;
}

/** Date du jour (fuseau de la machine : Europe/Paris en production), AAAA-MM-JJ. */
export function today(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

// ── la veille vidéo : le Journaliste regarde des vidéos YouTube la nuit (navigateur, sans clé API) ──
/** `pending` : demandée par Aymeric, pas encore analysée ; `done` : analysée ; `failed` : le Journaliste n'a pas pu. */
export const VIDEO_STATUSES = ['pending', 'done', 'failed'] as const;
export type VideoStatus = (typeof VIDEO_STATUSES)[number];
/** `auto` : trouvée par le Journaliste la nuit ; `manual` : collée par Aymeric dans l'onglet. */
export const VIDEO_SOURCES = ['auto', 'manual'] as const;
export type VideoSource = (typeof VIDEO_SOURCES)[number];

/** Les chiffres publics lus sur la page de la vidéo (null : pas visibles). */
export interface VideoStats {
  views: number | null;
  likes: number | null;
  comments: number | null;
  /** abonnés de la chaîne */
  subscribers: number | null;
}

export interface Video {
  id: string;
  /** l'identifiant YouTube (11 caractères) : une vidéo n'est analysée qu'une fois */
  youtubeId: string;
  url: string;
  status: VideoStatus;
  source: VideoSource;
  /** ce qu'Aymeric veut savoir (demande manuelle), '' sinon */
  note: string;
  title: string;
  channel: string;
  channelUrl: string;
  /** AAAA-MM-JJ, null si inconnue */
  publishedAt: string | null;
  /** « 12:34 », '' si inconnue */
  duration: string;
  /** le format (« tuto long », « short », « test produit », « vlog »…) */
  format: string;
  /** le thème AyLabs (« domotique », « homelab »…) */
  topic: string;
  stats: VideoStats;
  /** le bref bilan, 1 à 3 phrases (affiché dans la liste) */
  summary: string;
  /** l'analyse complète, en markdown (affichée au clic) */
  analysis: string;
  /** ce que disent les commentaires */
  audience: string;
  /** ce qui marche : formats, accroches, rythme… à reprendre */
  takeaways: string[];
  /** un sujet de vidéo pour AyLabs, '' si rien */
  idea: string;
  /** pourquoi l'analyse a échoué (status « failed ») */
  error: string;
  /** ce qu'a coûté l'analyse, en $ */
  cost: number;
  analyzedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Ce que le Journaliste évite les nuits suivantes : un créateur (sa chaîne) ou un type de vidéo (sujet, format…). */
export const EXCLUSION_KINDS = ['channel', 'topic'] as const;
export type ExclusionKind = (typeof EXCLUSION_KINDS)[number];
export const EXCLUSION_KIND_LABEL: Record<ExclusionKind, string> = { channel: 'Créateur', topic: 'Type de vidéo' };
export interface Exclusion {
  id: string;
  kind: ExclusionKind;
  /** le nom de la chaîne, ou le type de vidéo à éviter (« unboxing », « shorts »…) */
  value: string;
  /** la vidéo d'où vient l'exclusion, si elle vient d'un bouton */
  fromVideo: string | null;
  createdAt: string;
}

/** La veille de la nuit : à quelle heure, combien de vidéos, quel plafond de coût, sur quels thèmes. */
export interface VideoSettings {
  /** HH:MM (minuit par défaut) */
  hour: string;
  /** vidéos par nuit */
  perNight: number;
  /** plafond de coût par veille, en $ */
  maxCost: number;
  /** les thèmes AyLabs à chercher */
  topics: string[];
}

/** La dernière veille vidéo, et la demande « Lancer la veille maintenant ». */
export interface VideoRun {
  /** idle : rien ; requested : Aymeric a demandé une veille, pas encore prise ; running : en cours ; done / failed : la dernière */
  status: 'idle' | 'requested' | 'running' | 'done' | 'failed';
  requestedAt: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  /** night : la veille de la nuit ; manual : demandée depuis l'onglet ; request : une vidéo collée par Aymeric */
  trigger: 'night' | 'manual' | 'request' | null;
  /** vidéos analysées par la dernière veille */
  count: number;
  cost: number;
  /** un mot du Journaliste (ou l'erreur) */
  note: string;
}

/** Ce que le Journaliste lit avant sa veille. */
export interface VideoPlan {
  settings: VideoSettings;
  exclusions: Exclusion[];
  /** les vidéos collées par Aymeric, à analyser en premier */
  requests: Video[];
  /** les vidéos déjà vues (à ne pas reprendre) */
  seen: string[];
  /** ses dernières analyses, pour ne pas se répéter */
  recent: Pick<Video, 'youtubeId' | 'title' | 'channel' | 'format' | 'topic' | 'takeaways' | 'idea' | 'summary' | 'stats' | 'analyzedAt'>[];
  run: VideoRun;
  /** la veille complète est due : demandée depuis l'onglet */
  runRequested: boolean;
}

/** L'identifiant YouTube d'une adresse (watch, youtu.be, shorts, live, embed) ou d'un identifiant nu ; null sinon. */
export function youtubeId(input: string): string | null {
  const s = input.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`); } catch { return null; }
  const host = u.hostname.toLowerCase().replace(/^(www|m|music)\./, '');
  let id: string | null | undefined = null;
  if (host === 'youtu.be') id = u.pathname.split('/')[1];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    id = u.pathname === '/watch' ? u.searchParams.get('v') : /^\/(shorts|live|embed|v)\/([^/]+)/.exec(u.pathname)?.[2];
  }
  return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
}
export const youtubeUrl = (id: string) => `https://www.youtube.com/watch?v=${id}`;

/** Un passage du podcast : à `t` secondes, `agent` prend la parole (`text` : le début de ce qu'il dit). */
export interface PodcastChapter { t: number; agent: string; name: string; text: string }
/** Le podcast du daily (le dernier seulement) : la vidéo est servie par `GET /api/podcast/video`. */
export interface Podcast {
  date: string; title: string; duration: number; chapters: PodcastChapter[]; cost: number | null;
  size: number; updatedAt: string;
}

/** Un retour d'Aymeric sur le podcast (au moment `t` de la vidéo du `podcastDate`), relu avant chaque podcast suivant. */
export interface PodcastFeedback { id: string; podcastDate: string | null; t: number | null; text: string; appliedIn: string | null; createdAt: string }

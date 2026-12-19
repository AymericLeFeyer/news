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

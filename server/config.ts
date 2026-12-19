// Réglages, par variables d'environnement.
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export const PORT = Number(process.env.PORT || 3300);
export const HOST = process.env.HOST || '127.0.0.1';
export const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(root, 'data'));
export const DB_FILE = process.env.DB_FILE || path.join(DATA_DIR, 'news.db');
/** Adresse publique : origine autorisée pour les écritures depuis l'interface. */
export const PUBLIC_URL = (process.env.PUBLIC_URL || 'https://news.lefeyer.fr').replace(/\/$/, '');
/** Le QG (IP locale du homelab, sans Pangolin) : la tête des agents, lue dans son `GET /api/team`. */
export const QG_URL = (process.env.QG_URL || 'http://192.168.68.87:3280').replace(/\/$/, '');
/** Projets (IP locale du homelab, sans Pangolin ni en-tête Origin) : où partent les tâches « Ajouter une tâche ». */
export const PROJETS_URL = (process.env.PROJETS_URL || 'http://192.168.68.87:3290').replace(/\/$/, '');
/** Adresse publique de Projets : le lien vers la tâche créée. */
export const PROJETS_PUBLIC_URL = (process.env.PROJETS_PUBLIC_URL || 'https://projects.lefeyer.fr').replace(/\/$/, '');
/** Taille maximale d'une requête du Journaliste (200 Ko). */
export const AGENT_MAX_BYTES = 200 * 1024;
/** Longueur minimale du jeton du Journaliste. */
export const TOKEN_MIN = 24;

/**
 * Jeton du Journaliste (routes /api/agent/*), lu à chaque requête : absent ou trop court, ces routes répondent 503.
 */
export const newsToken = (): string | null => {
  const t = process.env.NEWS_TOKEN?.trim() ?? '';
  return t.length >= TOKEN_MIN ? t : null;
};

if (DB_FILE !== ':memory:') fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });

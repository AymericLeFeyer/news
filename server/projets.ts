// « Ajouter une tâche » : un élément d'une édition devient une tâche dans Projets, sur son projet, rangée dans une
// story (reprise par son titre si elle existe, créée sinon). Projets est joint par l'IP locale, sans en-tête Origin.
import { PROJETS_PUBLIC_URL, PROJETS_URL, PUBLIC_URL } from './config.ts';
import { HttpError, bad } from './http.ts';
import type { Action, Edition } from '../shared/types.ts';

interface Item { id: string; kind: 'tache' | 'story'; title: string }

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(PROJETS_URL + path, {
      method, signal: AbortSignal.timeout(10_000),
      ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    });
  } catch {
    throw new HttpError(502, 'Projets ne répond pas : réessaie dans un moment');
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (res.status === 404) throw new HttpError(404, 'Introuvable dans Projets');
  if (!res.ok) throw new HttpError(502, `Projets : ${data.error || `erreur ${res.status}`}`);
  return data;
}

/** Le lien vers une tâche dans Projets. */
export const taskUrl = (project: string, taskId: string) => `${PROJETS_PUBLIC_URL}/p/${encodeURIComponent(project)}?t=${encodeURIComponent(taskId)}`;

/** Crée la tâche d'une action ; renvoie son id. */
export async function createTask(e: Edition, a: Action): Promise<string> {
  const project = encodeURIComponent(a.project);
  let items: Item[];
  try {
    items = await call<Item[]>('GET', `/api/items?project=${project}&kind=story&status=all`);
  } catch (err) {
    if (err instanceof HttpError && err.status === 404) throw bad(`Le projet « ${a.project} » n’existe pas dans Projets`);
    throw err;
  }
  const want = a.story.trim().toLowerCase();
  const story = items.find((i) => i.kind === 'story' && i.title.trim().toLowerCase() === want)
    ?? await call<Item>('POST', '/api/items', { projectId: a.project, kind: 'story', title: a.story });
  const from = `Venu de News : ${e.kind === 'theme' ? 'le dossier' : 'l’édition'} du ${e.date}, « ${e.title} » (${PUBLIC_URL}/?jour=${e.date}${e.kind === 'theme' ? `#${e.id}` : ''})`;
  const task = await call<Item>('POST', '/api/items', {
    projectId: a.project, kind: 'tache', parentId: story.id, title: a.title,
    description: [a.detail.trim(), from].filter(Boolean).join('\n\n'),
  });
  return task.id;
}

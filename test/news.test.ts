// Le serveur, de bout en bout sur un port libre : réglages par défaut, publication du Journaliste (upsert), validation, jeton.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Day, Edition, EditionSummary, Settings, TeamAgent } from '../shared/types.ts';

const TOKEN = 'jeton-de-test-0123456789abcdef';
let server: Server;
let base = '';

// un faux QG sur un port libre : son équipe (GET /api/team)
let fakeQg: Server;
const TEAM = { agents: [
  { id: 'developpeur', name: 'Le Développeur', color: '#5fd4ff', look: { hat: { kind: 'bonnet', color: '#2b3242' } }, role: 'code' },
  { id: 'coach', name: 'Le Coach', color: '#f0782f' },
  { name: 'sans id', color: '#000' },
] };

// … qui fait aussi le faux Projets : un projet « news » avec une story, les créations notées
interface FakeItem { id: string; projectId: string; kind: string; title: string; parentId?: string | null; description?: string; origin?: string }
const fakeItems: FakeItem[] = [{ id: 's1', projectId: 'news', kind: 'story', title: 'Pour la prochaine édition' }];
const created: FakeItem[] = [];

before(async () => {
  const { createServer: http } = await import('node:http');
  fakeQg = http((req, res) => {
    const json = (status: number, data: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
    const url = new URL(req.url ?? '/', 'http://x');
    if (url.pathname === '/api/team') return json(200, TEAM);
    if (req.method === 'GET' && url.pathname === '/api/items') {
      const p = url.searchParams.get('project');
      if (p !== 'news') return json(404, { error: 'Introuvable' });
      return json(200, fakeItems.filter((i) => i.projectId === p && i.kind === url.searchParams.get('kind')));
    }
    if (req.method === 'POST' && url.pathname === '/api/items') {
      let raw = '';
      req.on('data', (c) => { raw += c; });
      req.on('end', () => {
        const item = { ...(JSON.parse(raw) as FakeItem), id: `i${fakeItems.length + 1}`, origin: req.headers.origin };
        fakeItems.push(item); created.push(item);
        json(200, item);
      });
      return;
    }
    json(404, { error: 'Introuvable' });
  });
  await new Promise<void>((r) => fakeQg.listen(0, '127.0.0.1', r));
  process.env.QG_URL = `http://127.0.0.1:${(fakeQg.address() as AddressInfo).port}`;
  process.env.PROJETS_URL = process.env.QG_URL;
  process.env.NEWS_TOKEN = TOKEN;
  const { createServer } = await import('../server/app.ts');
  server = createServer();
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => { server.closeAllConnections(); server.close(); fakeQg.closeAllConnections(); fakeQg.close(); });

async function call<T = unknown>(method: string, path: string, body?: unknown, token: string | null = null): Promise<{ status: number; data: T }> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (token) headers.authorization = `Bearer ${token}`;
  const r = await fetch(base + path, { method, headers, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
  const text = await r.text();
  let data: unknown = text;
  try { data = JSON.parse(text); } catch { /* texte */ }
  return { status: r.status, data: data as T };
}
const agent = <T = unknown>(method: string, path: string, body?: unknown) => call<T>(method, path, body, TOKEN);

const daily = (date: string, title = 'Le QG a livré News') => ({
  date, kind: 'daily', title, summary: 'Deux phrases. Trois au plus.', body: '# Titre\n\nDu **texte**.',
  interviews: [
    { agent: 'developpeur', name: 'Le Développeur', summary: 'News est en ligne.', text: 'J’ai fini la gazette.' },
    { agent: 'coach', name: 'Le Coach', text: 'Rien à signaler.' },
  ],
  kpis: [{ label: 'Tâches faites', value: 12 }, { label: 'Coût du jour', value: '3,20 $', hint: 'tous agents' }],
  sources: [{ title: 'Home Assistant 2026.12', url: 'https://www.home-assistant.io/blog/' }],
  cost: 0.42,
});

test('healthz', async () => {
  const r = await call('GET', '/healthz');
  assert.equal(r.status, 200);
  assert.equal(r.data, 'ok');
});

test('au premier démarrage : les six sujets et leur jour', async () => {
  const { data: s } = await call<Settings>('GET', '/api/settings');
  assert.equal(s.hour, '07:00');
  assert.deepEqual(s.themes.map((t) => t.id), ['semaine', 'coach', 'impression-3d', 'homelab', 'domotique', 'maison']);
  assert.deepEqual(s.schedule, { lun: 'semaine', mar: 'coach', mer: 'impression-3d', jeu: 'homelab', ven: 'domotique', sam: null, dim: 'maison' });
  assert.equal(s.themes.find((t) => t.id === 'coach')?.agent, 'coach');
  assert.equal(s.themes.find((t) => t.id === 'maison')?.kind, 'maison');
});

test('routes du Journaliste : sans jeton 401, mauvais jeton 401, sans NEWS_TOKEN 503', async () => {
  assert.equal((await call('GET', '/api/agent/settings')).status, 401);
  assert.equal((await call('GET', '/api/agent/settings', undefined, 'pas-le-bon-jeton-0123456789')).status, 401);
  assert.equal((await call('POST', '/api/agent/editions', daily('2026-12-01'), 'x')).status, 401);
  const r = await agent<Settings & { today: { date: string; weekday: string } }>('GET', '/api/agent/settings');
  assert.equal(r.status, 200);
  assert.equal(r.data.themes.length, 6);
  assert.match(r.data.today.date, /^\d{4}-\d{2}-\d{2}$/);

  process.env.NEWS_TOKEN = 'trop-court';
  assert.equal((await agent('GET', '/api/agent/settings')).status, 503);
  delete process.env.NEWS_TOKEN;
  assert.equal((await agent('POST', '/api/agent/editions', daily('2026-12-01'))).status, 503);
  process.env.NEWS_TOKEN = TOKEN;
  // les routes de l'interface restent ouvertes (Pangolin protège)
  assert.equal((await call('GET', '/api/editions')).status, 200);
});

test('publier une édition, puis la renvoyer : elle est remplacée (même id)', async () => {
  const first = await agent<{ edition: Edition; replaced: boolean }>('POST', '/api/agent/editions', daily('2026-12-17'));
  assert.equal(first.status, 200, JSON.stringify(first.data));
  assert.equal(first.data.replaced, false);
  assert.equal(first.data.edition.kpis[0]!.value, '12', 'un nombre devient du texte');
  assert.equal(first.data.edition.theme, null);

  const again = await agent<{ edition: Edition; replaced: boolean }>('POST', '/api/agent/editions', daily('2026-12-17', 'Titre corrigé'));
  assert.equal(again.data.replaced, true);
  assert.equal(again.data.edition.id, first.data.edition.id);
  assert.equal(again.data.edition.title, 'Titre corrigé');

  const dossier = await agent<{ edition: Edition }>('POST', '/api/agent/editions', { ...daily('2026-12-17', 'Homelab'), kind: 'theme', theme: 'homelab' });
  assert.equal(dossier.status, 200);
  assert.notEqual(dossier.data.edition.id, first.data.edition.id, 'un dossier du même jour ne remplace pas la quotidienne');

  const list = await call<EditionSummary[]>('GET', '/api/editions?kind=daily');
  assert.equal(list.data.length, 1);
  assert.ok(!('body' in list.data[0]!), 'la liste n’a pas les corps');

  const latest = await call<Day>('GET', '/api/editions/latest');
  assert.equal(latest.data.date, '2026-12-17');
  assert.equal(latest.data.daily?.title, 'Titre corrigé');
  assert.equal(latest.data.theme?.theme, 'homelab');
  assert.match(latest.data.daily!.body, /\*\*texte\*\*/);

  const one = await call<Edition>('GET', `/api/editions/${first.data.edition.id}`);
  assert.equal(one.data.interviews[0]!.name, 'Le Développeur');
  assert.equal(one.data.interviews[0]!.summary, 'News est en ligne.', 'le résumé de l’interview est gardé');
  assert.equal(one.data.interviews[1]!.summary, '', 'sans résumé : chaîne vide');
  assert.equal(one.data.interviews[1]!.text, 'Rien à signaler.', 'l’interview complète est gardée');
});

test('le Journaliste relit ses derniers numéros, corps compris (7 par défaut, 30 au plus)', async () => {
  for (const d of ['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16']) {
    await agent('POST', '/api/agent/editions', daily(d));
  }
  const r = await agent<Edition[]>('GET', '/api/agent/editions');
  assert.equal(r.status, 200);
  assert.equal(r.data.length, 7);
  assert.equal(r.data[0]!.date, '2026-12-17');
  assert.ok(r.data.every((e) => typeof e.body === 'string' && e.body.length > 0));
  const themes = await agent<Edition[]>('GET', '/api/agent/editions?kind=theme&theme=homelab&limit=3');
  assert.deepEqual(themes.data.map((e) => e.title), ['Homelab']);
  assert.equal((await agent('GET', '/api/agent/editions?limit=31')).status, 400);
  assert.equal((await call('GET', '/api/agent/editions')).status, 401);
});

test('navigation par jour et suppression', async () => {
  const day = await call<Day>('GET', '/api/editions/day/2026-12-16');
  assert.equal(day.data.prev, '2026-12-15');
  assert.equal(day.data.next, '2026-12-17');
  assert.equal((await call('GET', '/api/editions/day/2026-02-30')).status, 400);
  const id = day.data.daily!.id;
  assert.equal((await call('DELETE', `/api/editions/${id}`)).status, 200);
  assert.equal((await call('GET', `/api/editions/${id}`)).status, 404);
  assert.equal((await call('DELETE', `/api/editions/${id}`)).status, 404);
});

test('une édition mal formée est refusée avec un message lisible', async () => {
  const bad = async (patch: Record<string, unknown>) => {
    const r = await agent<{ error: string }>('POST', '/api/agent/editions', { ...daily('2026-12-18'), ...patch });
    assert.equal(r.status, 400, JSON.stringify(patch));
    return r.data.error;
  };
  assert.match(await bad({ date: '18/12/2026' }), /AAAA-MM-JJ/);
  assert.match(await bad({ kind: 'theme' }), /sujet/);
  assert.match(await bad({ theme: 'homelab' }), /quotidienne/);
  assert.match(await bad({ title: '' }), /titre/);
  await bad({ sources: [{ title: 'x', url: 'javascript:alert(1)' }] });
  await bad({ cost: -1 });
  // corps trop gros : 413
  const huge = await agent('POST', '/api/agent/editions', { ...daily('2026-12-18'), body: 'x'.repeat(210 * 1024) });
  assert.equal(huge.status, 413);
});

test('réglages : validés (ids uniques, planning vers des sujets existants, heure HH:MM)', async () => {
  const { data: s } = await call<Settings>('GET', '/api/settings');
  const put = (v: unknown) => call<Settings & { error?: string }>('PUT', '/api/settings', v);

  const ok = await put({ ...s, hour: '06:30', schedule: { ...s.schedule, sam: 'domotique' },
    themes: [...s.themes, { id: 'velo', label: 'Vélo', kind: 'veille', brief: 'Les nouveautés vélo', agent: 'ignore' }] });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.equal(ok.data.hour, '06:30');
  assert.equal(ok.data.schedule.sam, 'domotique');
  assert.equal(ok.data.themes.find((t) => t.id === 'velo')?.agent, undefined, 'agent seulement pour un sujet « agent »');

  assert.equal((await put({ ...s, hour: '7h' })).status, 400);
  assert.equal((await put({ ...s, hour: '24:00' })).status, 400);
  assert.match((await put({ ...s, themes: [...s.themes, s.themes[0]] })).data.error!, /identifiant/);
  assert.match((await put({ ...s, themes: s.themes.filter((t) => t.id !== 'maison') })).data.error!, /n’existe pas/);
  assert.equal((await put({ ...s, themes: [...s.themes, { id: 'Pas Bon', label: 'x', kind: 'veille' }] })).status, 400);
  assert.match((await put({ ...s, themes: [...s.themes, { id: 'x', label: 'x', kind: 'agent' }] })).data.error!, /agent/);
  assert.equal((await put({ ...s, themes: [...s.themes, { id: 'x', label: 'x', kind: 'autre' }] })).status, 400);

  // ce qui a été refusé n'a rien changé
  const after = await call<Settings>('GET', '/api/settings');
  assert.equal(after.data.hour, '06:30');
  assert.ok(after.data.themes.some((t) => t.id === 'velo'));
});

test('l’équipe du QG : nom, couleur et tenue de chaque agent, pour leur tête', async () => {
  const r = await call<TeamAgent[]>('GET', '/api/team');
  assert.equal(r.status, 200);
  assert.deepEqual(r.data, [
    { id: 'developpeur', name: 'Le Développeur', color: '#5fd4ff', look: { hat: { kind: 'bonnet', color: '#2b3242' } } },
    { id: 'coach', name: 'Le Coach', color: '#f0782f' },
  ]);
});

test('« Ajouter une tâche » : la tâche part dans Projets, rangée dans sa story, une seule fois', async () => {
  const actions = [
    { title: 'Changer la pile du capteur du salon', detail: 'Batterie à 8 %.', project: 'news', story: 'pour la prochaine ÉDITION' },
    { title: 'Ranger les vieux sujets', project: 'news' },
    { title: 'Un projet qui n’existe pas', project: 'nulle-part' },
  ];
  const r = await agent<{ edition: Edition }>('POST', '/api/agent/editions', { ...daily('2026-11-15'), actions });
  assert.equal(r.status, 200);
  const e = r.data.edition;
  assert.deepEqual(e.actions.map((a) => [a.story, a.taskId]), [['pour la prochaine ÉDITION', null], ['Depuis News', null], ['Depuis News', null]]);

  // story existante (même titre, casse ignorée) : la tâche y est rangée, avec un lien vers l'édition
  const t1 = await call<{ edition: Edition; taskId: string; url: string; created: boolean }>('POST', `/api/editions/${e.id}/actions/0/task`, {});
  assert.equal(t1.status, 200);
  assert.equal(t1.data.created, true);
  const task = created.at(-1)!;
  assert.deepEqual([task.projectId, task.kind, task.parentId, task.title, task.origin], ['news', 'tache', 's1', 'Changer la pile du capteur du salon', undefined]);
  assert.match(task.description!, /^Batterie à 8 %\.\n\nVenu de News : l’édition du 2026-11-15/);
  assert.equal(t1.data.url, `https://projects.lefeyer.fr/p/news?t=${task.id}`);
  assert.equal(t1.data.edition.actions[0]!.taskId, task.id);

  // deuxième clic : pas de doublon
  const n = created.length;
  const again = await call<{ created: boolean; taskId: string }>('POST', `/api/editions/${e.id}/actions/0/task`, {});
  assert.equal(again.data.created, false);
  assert.equal(again.data.taskId, task.id);
  assert.equal(created.length, n);

  // story absente : créée d'abord (« Depuis News »), puis la tâche dedans
  const t2 = await call<{ taskId: string }>('POST', `/api/editions/${e.id}/actions/1/task`, {});
  assert.equal(t2.status, 200);
  const [story, task2] = created.slice(-2);
  assert.deepEqual([story!.kind, story!.title], ['story', 'Depuis News']);
  assert.equal(task2!.parentId, story!.id);

  // projet inconnu dans Projets : 400 lisible ; action inexistante : 404
  const bad = await call<{ error: string }>('POST', `/api/editions/${e.id}/actions/2/task`, {});
  assert.equal(bad.status, 400);
  assert.match(bad.data.error, /nulle-part/);
  assert.equal((await call('POST', `/api/editions/${e.id}/actions/9/task`, {})).status, 404);

  // le Journaliste republie l'édition : la tâche déjà créée reste liée (même projet, même titre)
  const re = await agent<{ edition: Edition }>('POST', '/api/agent/editions', { ...daily('2026-11-15'), actions });
  assert.equal(re.data.edition.actions[0]!.taskId, task.id);
  assert.equal(re.data.edition.actions[2]!.taskId, null);

  // projet mal écrit : refusé à la publication
  const ko = await agent<{ error: string }>('POST', '/api/agent/editions', { ...daily('2026-11-16'), actions: [{ title: 'x', project: 'Pas Un Id' }] });
  assert.equal(ko.status, 400);
});

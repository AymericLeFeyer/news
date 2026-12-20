// La veille vidéo, de bout en bout : vidéo collée par Aymeric, veille demandée, analyses du Journaliste, exclusions, réglages.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { youtubeId, type Exclusion, type Settings, type Video, type VideoPlan, type VideoRun } from '../shared/types.ts';

const TOKEN = 'jeton-de-test-0123456789abcdef';
let server: Server;
let base = '';

before(async () => {
  process.env.NEWS_TOKEN = TOKEN;
  process.env.QG_URL = 'http://127.0.0.1:9';
  const { createServer } = await import('../server/app.ts');
  server = createServer();
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => { server.closeAllConnections(); server.close(); });

async function call<T = unknown>(method: string, path: string, body?: unknown, token: string | null = null): Promise<{ status: number; data: T }> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (token) headers.authorization = `Bearer ${token}`;
  const r = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text();
  let data: unknown = text;
  try { data = JSON.parse(text); } catch { /* texte */ }
  return { status: r.status, data: data as T };
}
const agent = <T = unknown>(method: string, path: string, body?: unknown) => call<T>(method, path, body, TOKEN);

const analysis = (url: string, extra: Record<string, unknown> = {}) => ({
  url, title: 'Ma maison se pilote toute seule', channel: 'Domo Pote', channelUrl: 'https://www.youtube.com/@domopote',
  publishedAt: '2026-12-18', duration: '14:02', format: 'tuto long', topic: 'domotique',
  stats: { views: '12 400', likes: 830, comments: 96, subscribers: null },
  summary: 'Un tuto Home Assistant bien rythmé.', analysis: '## Le fond\n\nDu **concret**.', audience: 'On réclame la suite.',
  takeaways: ['Accroche en 10 s', 'Chapitres clairs'], idea: 'Faire la même chose avec Matter.', cost: 0.31, ...extra,
});

test('l’identifiant YouTube : watch, youtu.be, shorts, live, embed, id nu ; le reste est refusé', () => {
  assert.equal(youtubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42'), 'dQw4w9WgXcQ');
  assert.equal(youtubeId('youtu.be/dQw4w9WgXcQ?si=abc'), 'dQw4w9WgXcQ');
  assert.equal(youtubeId('https://m.youtube.com/shorts/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(youtubeId('https://www.youtube.com/live/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(youtubeId('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(youtubeId('dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(youtubeId('https://vimeo.com/123456'), null);
  assert.equal(youtubeId('https://www.youtube.com/watch?v=trop-court'), null);
  assert.equal(youtubeId('https://evil.example/watch?v=dQw4w9WgXcQ'), null);
});

test('réglages : la veille vidéo a ses valeurs par défaut et se valide', async () => {
  const { data: s } = await call<Settings>('GET', '/api/settings');
  assert.deepEqual({ hour: s.videos.hour, perNight: s.videos.perNight, maxCost: s.videos.maxCost }, { hour: '00:00', perNight: 3, maxCost: 2 });
  assert.ok(s.videos.topics.length > 0);
  assert.equal((await call('PUT', '/api/settings', { ...s, videos: { ...s.videos, perNight: 0 } })).status, 400);
  assert.equal((await call('PUT', '/api/settings', { ...s, videos: { ...s.videos, maxCost: 50 } })).status, 400);
  const ok = await call<Settings>('PUT', '/api/settings', { ...s, videos: { ...s.videos, perNight: 5, maxCost: 1.5, topics: ['impression 3D', 'impression 3D'] } });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.equal(ok.data.videos.perNight, 5);
  assert.deepEqual(ok.data.videos.topics, ['impression 3D']);
  // des réglages envoyés sans veille vidéo (ancienne interface) : ses valeurs par défaut
  const { videos: _v, ...old } = s;
  assert.equal((await call<Settings>('PUT', '/api/settings', old)).data.videos.perNight, 3);
});

test('routes vidéo du Journaliste : jeton exigé', async () => {
  assert.equal((await call('GET', '/api/agent/videos/plan')).status, 401);
  assert.equal((await call('POST', '/api/agent/videos', analysis('dQw4w9WgXcQ'))).status, 401);
  assert.equal((await call('POST', '/api/agent/videos/run', { status: 'running' })).status, 401);
});

test('une vidéo collée par Aymeric attend le Journaliste, qui l’analyse ; la recoller ne la duplique pas', async () => {
  assert.equal((await call('POST', '/api/videos', { url: 'https://vimeo.com/1' })).status, 400);
  const asked = await call<{ video: Video; created: boolean }>('POST', '/api/videos', { url: 'https://youtu.be/aaaaaaaaaa1', note: 'Pourquoi ça marche ?' });
  assert.equal(asked.status, 200, JSON.stringify(asked.data));
  assert.equal(asked.data.created, true);
  assert.equal(asked.data.video.status, 'pending');
  assert.equal(asked.data.video.source, 'manual');
  assert.equal((await call<{ created: boolean }>('POST', '/api/videos', { url: 'https://www.youtube.com/watch?v=aaaaaaaaaa1' })).data.created, false);

  let plan = (await agent<VideoPlan>('GET', '/api/agent/videos/plan')).data;
  assert.deepEqual(plan.requests.map((v) => v.youtubeId), ['aaaaaaaaaa1']);
  assert.equal(plan.requests[0]!.note, 'Pourquoi ça marche ?');
  assert.equal(plan.runRequested, false);

  const done = await agent<{ video: Video; replaced: boolean }>('POST', '/api/agent/videos', analysis('https://youtu.be/aaaaaaaaaa1'));
  assert.equal(done.status, 200, JSON.stringify(done.data));
  assert.equal(done.data.replaced, true);
  assert.equal(done.data.video.id, asked.data.video.id);
  assert.equal(done.data.video.status, 'done');
  assert.equal(done.data.video.source, 'manual', 'une vidéo demandée reste « demandée »');
  assert.equal(done.data.video.stats.views, 12400, '« 12 400 » devient un nombre');
  assert.equal(done.data.video.note, 'Pourquoi ça marche ?');

  plan = (await agent<VideoPlan>('GET', '/api/agent/videos/plan')).data;
  assert.equal(plan.requests.length, 0);
  assert.ok(plan.seen.includes('aaaaaaaaaa1'));
  assert.equal(plan.recent[0]!.title, 'Ma maison se pilote toute seule');

  const list = await call<Video[]>('GET', '/api/videos');
  assert.ok(!('analysis' in list.data[0]!), 'la liste n’a pas l’analyse complète');
  const full = await call<Video>('GET', `/api/videos/${asked.data.video.id}`);
  assert.match(full.data.analysis, /\*\*concret\*\*/);
  assert.equal((await call<{ created: boolean; video: Video }>('POST', '/api/videos', { url: 'aaaaaaaaaa1' })).data.video.status, 'done');
});

test('une analyse mal formée ou ratée', async () => {
  assert.equal((await agent('POST', '/api/agent/videos', { ...analysis('bbbbbbbbbb1'), title: '' })).status, 400);
  assert.equal((await agent('POST', '/api/agent/videos', { ...analysis('bbbbbbbbbb1'), url: 'https://vimeo.com/1' })).status, 400);
  assert.equal((await agent('POST', '/api/agent/videos', { url: 'bbbbbbbbbb1', status: 'failed' })).status, 400, 'un échec dit pourquoi');
  const failed = await agent<{ video: Video }>('POST', '/api/agent/videos', { url: 'bbbbbbbbbb1', status: 'failed', error: 'Vidéo privée' });
  assert.equal(failed.data.video.status, 'failed');
  // Aymeric la redemande : elle repart en attente
  const again = await call<{ video: Video; created: boolean }>('POST', '/api/videos', { url: 'bbbbbbbbbb1' });
  assert.equal(again.data.video.status, 'pending');
  assert.equal(again.data.video.error, '');
});

test('éviter un créateur ou un type : listé pour le Journaliste, créateur refusé à la publication', async () => {
  const add = await call<{ exclusion: Exclusion; created: boolean }>('POST', '/api/videos/exclusions', { kind: 'channel', value: 'Domo Pote' });
  assert.equal(add.data.created, true);
  assert.equal((await call<{ created: boolean }>('POST', '/api/videos/exclusions', { kind: 'channel', value: ' domo pote ' })).data.created, false);
  assert.equal((await call('POST', '/api/videos/exclusions', { kind: 'chaine', value: 'x' })).status, 400);
  assert.equal((await call('POST', '/api/videos/exclusions', { kind: 'topic', value: '' })).status, 400);
  await call('POST', '/api/videos/exclusions', { kind: 'topic', value: 'unboxing' });

  const plan = (await agent<VideoPlan>('GET', '/api/agent/videos/plan')).data;
  assert.deepEqual(plan.exclusions.map((e) => `${e.kind}:${e.value}`).sort(), ['channel:Domo Pote', 'topic:unboxing']);

  const refused = await agent<{ error: string }>('POST', '/api/agent/videos', analysis('ccccccccc11', { channel: 'DOMO POTE' }));
  assert.equal(refused.status, 409);
  assert.match(refused.data.error, /éviter/);
  // une vidéo demandée par Aymeric passe, même d'un créateur évité
  await call('POST', '/api/videos', { url: 'ccccccccc11' });
  assert.equal((await agent('POST', '/api/agent/videos', analysis('ccccccccc11'))).status, 200);

  assert.equal((await call('DELETE', `/api/videos/exclusions/${add.data.exclusion.id}`)).status, 200);
  assert.equal((await call('DELETE', `/api/videos/exclusions/${add.data.exclusion.id}`)).status, 404);
  assert.equal((await agent('POST', '/api/agent/videos', analysis('ddddddddd11'))).status, 200);
});

test('« Lancer la veille maintenant » : demandée, prise par le Journaliste, finie', async () => {
  assert.equal((await call<VideoRun>('GET', '/api/videos/run')).data.status, 'idle');
  assert.equal((await call<VideoRun>('POST', '/api/videos/run')).data.status, 'requested');
  assert.equal((await call<VideoRun>('DELETE', '/api/videos/run')).data.status, 'idle', 'annulée avant de commencer');
  const req = await call<VideoRun>('POST', '/api/videos/run');
  assert.ok(req.data.requestedAt);
  assert.equal((await agent<VideoPlan>('GET', '/api/agent/videos/plan')).data.runRequested, true);

  const run = await agent<VideoRun>('POST', '/api/agent/videos/run', { status: 'running', trigger: 'manual' });
  assert.equal(run.data.status, 'running');
  assert.equal(run.data.requestedAt, null);
  assert.equal((await agent<VideoPlan>('GET', '/api/agent/videos/plan')).data.runRequested, false);
  assert.equal((await call('POST', '/api/videos/run')).status, 409, 'pas deux veilles à la fois');

  const end = await agent<VideoRun>('POST', '/api/agent/videos/run', { status: 'done', trigger: 'manual', count: 3, cost: 1.2, note: '3 vidéos' });
  assert.equal(end.data.status, 'done');
  assert.equal(end.data.count, 3);
  assert.ok(end.data.finishedAt);
  assert.equal((await agent('POST', '/api/agent/videos/run', { status: 'fini' })).status, 400);
});

test('retirer une vidéo', async () => {
  const { data: list } = await call<Video[]>('GET', '/api/videos');
  const v = list.find((x) => x.youtubeId === 'ddddddddd11')!;
  assert.equal((await call('DELETE', `/api/videos/${v.id}`)).status, 200);
  assert.equal((await call('GET', `/api/videos/${v.id}`)).status, 404);
});

test('un échec ne remplace pas une analyse réussie ; une vidéo à éviter est comparée sans accents', async () => {
  await agent('POST', '/api/agent/videos', analysis('eeeeeeeee11', { channel: 'Café Domo' }));
  const r = await agent('POST', '/api/agent/videos', { url: 'eeeeeeeee11', status: 'failed', error: 'Vidéo privée' });
  assert.equal(r.status, 409);
  const { data: list } = await call<Video[]>('GET', '/api/videos');
  assert.equal(list.find((v) => v.youtubeId === 'eeeeeeeee11')!.status, 'done');
  await call('POST', '/api/videos/exclusions', { kind: 'channel', value: 'cafe domo' });
  assert.equal((await agent('POST', '/api/agent/videos', analysis('fffffffff11', { channel: 'CAFÉ DOMO' }))).status, 409);
  // la même chaîne reconnue par son adresse
  await call('POST', '/api/videos/exclusions', { kind: 'channel', value: 'https://www.youtube.com/@autre' });
  assert.equal((await agent('POST', '/api/agent/videos', analysis('ggggggggg11', { channel: 'Autre', channelUrl: 'https://www.youtube.com/@autre' }))).status, 409);
});

test('analyse : adresses et nombres invalides refusés, miniature jamais d’HTML', async () => {
  assert.equal((await agent('POST', '/api/agent/videos', analysis('hhhhhhhhh11', { channelUrl: 'javascript:alert(1)' }))).status, 400);
  assert.equal((await agent('POST', '/api/agent/videos', analysis('hhhhhhhhh11', { publishedAt: '18/12/2026' }))).status, 400);
  assert.equal((await agent('POST', '/api/agent/videos', analysis('hhhhhhhhh11', { stats: { views: -5 } }))).status, 400);
  assert.equal((await agent('POST', '/api/agent/videos', analysis('hhhhhhhhh11', { takeaways: new Array(13).fill('x') }))).status, 400);
  assert.equal((await agent('POST', '/api/agent/videos', analysis('hhhhhhhhh11', { stats: { views: '1,2 M' } }))).status, 400, 'pas de devinette sur « 1,2 M »');
});

test('une veille coincée « en cours » depuis plus de 3 h n’empêche pas d’en demander une autre', async () => {
  const { db } = await import('../server/db.ts');
  const run = (await call<VideoRun>('GET', '/api/videos/run')).data;
  await agent('POST', '/api/agent/videos/run', { status: 'running' });
  assert.equal((await call('POST', '/api/videos/run')).status, 409);
  const old = new Date(Date.now() - 4 * 3600_000).toISOString();
  db.prepare('UPDATE video_run SET data = ? WHERE id = 1').run(JSON.stringify({ ...run, status: 'running', startedAt: old }));
  assert.equal((await call<VideoRun>('POST', '/api/videos/run')).data.status, 'requested');
  await call('DELETE', '/api/videos/run');
});

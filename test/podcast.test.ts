// Le podcast du daily : le Journaliste envoie un MP4 (jeton), News ne garde que le dernier et le sert par plages.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Podcast } from '../shared/types.ts';

const TOKEN = 'jeton-de-test-podcast-0123456789';
let server: Server;
let base = '';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'news-podcast-'));

before(async () => {
  process.env.DATA_DIR = tmp;
  process.env.NEWS_TOKEN = TOKEN;
  const { createServer } = await import('../server/app.ts');
  server = createServer();
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => { server.closeAllConnections(); server.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

/** Un faux MP4 : la boîte ftyp suivie d'octets reconnaissables. */
const mp4 = (fill: number, n = 4096) => { const b = Buffer.alloc(n, fill); b.write('\0\0\0\x18ftypisom', 0, 'latin1'); return b; };
const meta = (date: string) => Buffer.from(JSON.stringify({
  date, title: `Le daily du ${date}`, duration: 42.5,
  chapters: [{ t: 0, agent: 'journaliste', name: 'Journaliste', text: 'Bonjour' }, { t: 12, agent: 'chef-tech', name: 'Tony', text: 'Proxmox' }],
})).toString('base64url');
const send = (body: Buffer, m: string, token: string | null = TOKEN) => fetch(`${base}/api/agent/podcast`, {
  method: 'PUT', body, headers: { 'content-type': 'video/mp4', 'x-podcast-meta': m, ...(token ? { authorization: `Bearer ${token}` } : {}) },
});

test('pas de podcast au départ', async () => {
  const r = await fetch(`${base}/api/podcast`);
  assert.deepEqual(await r.json(), { podcast: null });
  assert.equal((await fetch(`${base}/api/podcast/video`)).status, 404);
});

test('jeton obligatoire, MP4 et fiche valides', async () => {
  assert.equal((await send(mp4(1), meta('2026-12-20'), null)).status, 401);
  assert.equal((await send(Buffer.alloc(4096, 7), meta('2026-12-20'))).status, 400);
  assert.equal((await send(mp4(1), 'pas-du-json')).status, 400);
  assert.equal((await fetch(`${base}/api/podcast`).then((r) => r.json()) as { podcast: unknown }).podcast, null);
});

test('envoi, remplacement, lecture par plages', async () => {
  let r = await send(mp4(1), meta('2026-12-19'));
  assert.equal(r.status, 200);
  r = await send(mp4(2, 8192), meta('2026-12-20'));
  assert.equal(r.status, 200);
  const { podcast } = await fetch(`${base}/api/podcast`).then((x) => x.json()) as { podcast: Podcast };
  assert.equal(podcast.date, '2026-12-20');
  assert.equal(podcast.size, 8192);
  assert.equal(podcast.chapters[1]!.name, 'Tony');
  // un seul fichier vidéo dans le dossier : l'ancien est remplacé, aucun temporaire ne traîne
  assert.deepEqual(fs.readdirSync(tmp).sort(), ['podcast.json', 'podcast.mp4']);
  const full = await fetch(`${base}/api/podcast/video`);
  assert.equal(full.status, 200);
  assert.equal(full.headers.get('accept-ranges'), 'bytes');
  assert.equal((await full.arrayBuffer()).byteLength, 8192);
  const part = await fetch(`${base}/api/podcast/video`, { headers: { range: 'bytes=100-199' } });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('content-range'), 'bytes 100-199/8192');
  const bytes = new Uint8Array(await part.arrayBuffer());
  assert.equal(bytes.length, 100);
  assert.ok(bytes.every((b) => b === 2));
  assert.equal((await fetch(`${base}/api/podcast/video`, { headers: { range: 'bytes=9000-' } })).status, 416);
});

test('les retours d’Aymeric : notés, lus par le Journaliste, marqués « pris en compte », supprimables', async () => {
  const post = (b: unknown) => fetch(`${base}/api/podcast/feedback`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
  assert.equal((await post({ text: '' })).status, 400);
  const a = await (await post({ text: 'Plus court, et commence par la santé', t: 42 })).json() as { id: string; podcastDate: string; t: number };
  assert.equal(a.podcastDate, '2026-12-20');
  assert.equal(a.t, 42);
  const b = await (await post({ text: 'Tony parle trop vite' })).json() as { id: string };
  assert.equal((await fetch(`${base}/api/agent/podcast/feedback`)).status, 401);
  const forAgent = await (await fetch(`${base}/api/agent/podcast/feedback`, { headers: { authorization: `Bearer ${TOKEN}` } })).json() as { id: string; text: string }[];
  assert.deepEqual(forAgent.map((f) => f.id), [a.id, b.id], 'du plus ancien au plus récent');
  const m = Buffer.from(JSON.stringify({ date: '2026-12-21', title: 'x', duration: 10, feedbackIds: [a.id] })).toString('base64url');
  assert.equal((await send(mp4(3), m)).status, 200);
  const list = await (await fetch(`${base}/api/podcast/feedback`)).json() as { id: string; appliedIn: string | null }[];
  assert.equal(list.find((f) => f.id === a.id)!.appliedIn, '2026-12-21');
  assert.equal(list.find((f) => f.id === b.id)!.appliedIn, null);
  assert.equal((await fetch(`${base}/api/podcast/feedback/${b.id}`, { method: 'DELETE' })).status, 200);
  assert.equal((await fetch(`${base}/api/podcast/feedback/${b.id}`, { method: 'DELETE' })).status, 404);
});

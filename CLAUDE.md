# CLAUDE.md — News

La gazette quotidienne du QG AyLabs (`~/Git/qg-aylabs`) : l'agent Journaliste (sur le Mac) écrit chaque jour une édition et un dossier, les pousse ici par l'API ; News les affiche et garde les réglages (heure de parution, sujet approfondi de chaque jour). Node 24 TypeScript (type stripping), `node:http`, `node:sqlite`, zod ; interface React 19 + Vite + Tailwind 4 + Vibe Design 1.9.0 (même base que `~/Git/projets`).

## Modèle (`shared/types.ts`)
- `Edition` : `date` (AAAA-MM-JJ, jour couvert = parution), `kind` `daily` | `theme`, `theme` (id du sujet, dossiers seulement), `title`, `summary`, `body` (markdown), `interviews` [{agent, name, summary (1-2 phrases, affiché en tête ; l’interview complète `text` se déplie), text}], `kpis` [{label, value, hint?}], `sources` [{title, url}], `actions` [{title, detail, project (id dans Projets), story (titre ; « Depuis News » par défaut), taskId}], `cost` ($). Unique par (date, kind, theme) : republier remplace (même id).
- `Settings` (une ligne JSON) : `hour` HH:MM, `schedule` { lun…dim → id de sujet ou null }, `themes` [{id, label, kind `qg`|`agent`|`veille`|`maison`, brief, agent?}]. Sujets par défaut dans `server/seed.ts` (premier démarrage seulement).

## API (`server/routes.ts`)
- Interface, sans auth (Pangolin) : `GET /api/editions?kind=&theme=&before=&limit=` (sans body), `GET /api/editions/latest` (jour le plus récent : `{date, daily, theme, themes, prev, next}`), `GET /api/editions/day/:date`, `GET/DELETE /api/editions/:id`, `GET/PUT /api/settings`.
- Journaliste, `Authorization: Bearer <NEWS_TOKEN>` (≥ 24 caractères, comparé à temps constant, vérifié avant de lire le corps ; absent → 503) : `GET /api/agent/settings` (réglages + `today: {date, weekday, theme}`), `GET /api/agent/editions?limit=&kind=&theme=` (avec body, 7 par défaut, 30 au plus), `POST /api/agent/editions` (upsert, corps ≤ 200 Ko). Seules ces routes passent sans la connexion Pangolin (news.lefeyer.fr).
- « Ajouter une tâche » (panneau « À traiter ») : `POST /api/editions/:id/actions/:i/task` → `server/projets.ts` crée la tâche dans Projets (`PROJETS_URL`, IP locale `http://192.168.68.87:3290`, sans en-tête Origin), rangée dans la story du même titre (créée sinon), avec un lien vers l'édition ; l'id de la tâche est gardé (pas de doublon, même quand le Journaliste republie : même projet + même titre).
- `GET /api/team` : les agents du QG (id, nom, couleur, tenue), lus dans `GET <QG_URL>/api/team` (`server/qg.ts`, IP locale `http://192.168.68.87:3280`, cache 10 min). L'interface dessine leur tête dans « Paroles d'agents » avec `web/src/components/CharacterArt.tsx`, copie de celui du QG (à garder identique) ; QG injoignable → initiale.
- Le Markdown est rendu par `web/src/components/Markdown.tsx` en éléments React (jamais de HTML injecté, liens http(s)/mailto seulement).

## Veille vidéo (`server/videos.ts`, onglet « Vidéos » `/videos`)
Le Journaliste regarde des vidéos YouTube la nuit (navigateur, sans clé API ni analyse de l'image) et publie une analyse par vidéo. Modèle `Video` (unique par id YouTube, `status` pending | done | failed, `source` auto | manual), `Exclusion` (channel | topic), `VideoRun` (dernière veille), réglages `Settings.videos` {hour 00:00, perNight 3, maxCost 2 $, topics}.
- Interface : `GET /api/videos` (sans `analysis`), `GET/DELETE /api/videos/:id`, `POST /api/videos {url, note}` (Aymeric colle une vidéo → pending), `GET/POST/DELETE /api/videos/run` (« Lancer la veille maintenant » → requested), `GET/POST /api/videos/exclusions`, `DELETE /api/videos/exclusions/:id`.
- Journaliste (jeton) : `GET /api/agent/videos/plan` (réglages, exclusions, `requests` en attente, `seen`, `recent`, `run`, `runRequested`), `POST /api/agent/videos/run {status running|done|failed, trigger night|manual|request, count, cost, note}`, `POST /api/agent/videos` (upsert par id YouTube ; créateur évité refusé en 409 sauf vidéo demandée ; un échec n'écrase pas une analyse). Le moteur du QG lit le plan toutes les quelques minutes : veille demandée ou vidéo en attente → il lance le Journaliste.

## Podcast du daily (`server/podcast.ts`, lecteur `web/src/components/PodcastPlayer.tsx`)
Après l'édition quotidienne, le Journaliste (sur le Mac, `moteur/podcast.ts` du QG) fait une vidéo de 5 min au plus où les chefs donnent leur récap à tour de rôle (voix Piper, animation Remotion) et l'envoie ici. **Seule la dernière est gardée** : `DATA_DIR/podcast.mp4` + `podcast.json`, remplacés à chaque envoi (temporaire puis renommage).
- Journaliste : `PUT /api/agent/podcast` (corps = MP4 brut ≤ 300 Mo, vérifié par la boîte `ftyp` ; en-tête `x-podcast-meta` = JSON base64url `{date, title, duration, chapters [{t, agent, name, text}], cost}`). Traité dans `app.ts` hors du routeur JSON.
- Interface : `GET /api/podcast` → `{ podcast }` (ou null), `GET /api/podcast/video` (lecture par plages, obligatoire pour Safari / iPhone). Le lecteur s'affiche sur la page du jour du podcast (`podcast.date === day.date`), chapitres cliquables avec la tête de chaque agent.

## Déploiement
Commit sur main puis `~/.claude/bin/ship ~/Git/news` (pipeline Release → stack Dockhand `news`, port 3300, volume `news-data`, variable `NEWS_TOKEN`). Tests : `npm test` (serveur réel sur un port libre), `npm run typecheck`.

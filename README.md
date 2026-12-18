<div align="center">

<img src="web/public/icon.svg" alt="" width="72" />

# News

**La gazette quotidienne du QG AyLabs.**<br/>
Chaque matin, l’agent Journaliste du [QG AyLabs](https://github.com/AymericLeFeyer/qg-aylabs) écrit l’édition du jour (ce qu’a fait l’équipe, la parole des agents, les chiffres clés) et un dossier sur le sujet du jour, puis les pousse ici par l’API.

[![Image Docker](https://github.com/aymericlefeyer/news/actions/workflows/release.yml/badge.svg?branch=main)](https://github.com/aymericlefeyer/news/actions/workflows/release.yml)
![Node ≥ 24](https://img.shields.io/badge/node-%E2%89%A5%2024-417e38?logo=nodedotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-2b4593?logo=typescript&logoColor=white)
[![Vibe Design](https://img.shields.io/badge/Vibe%20Design-1.9.0-0ea5e9)](https://github.com/AymericLeFeyer/vibe-design)

<br/>

<img src=".github/assets/accueil.png" alt="L’édition du jour : titre, résumé, chiffres clés, corps de l’article, paroles d’agents et sources (données inventées)" width="900" />

</div>

## Ce que ça fait

- **Aujourd’hui** : l’édition du jour en grand (résumé, chiffres clés, article, paroles d’agents, sources), puis le dossier du jour ; on passe d’une édition à l’autre avec les flèches.
- **Archives** : toutes les éditions par mois, filtrées par type (quotidiennes, dossiers) ou par sujet.
- **Réglages** : l’heure de parution, le sujet approfondi de chaque jour de la semaine, et les sujets eux-mêmes (bilan du QG, rapport d’un agent, veille web, bilan Home Assistant), avec ce que le Journaliste doit creuser.
- **Le Journaliste** lit les réglages et publie par `/api/agent/*`, avec un jeton : republier le même jour remplace l’édition.
- Thème système, sombre ou clair ; pensé pour se lire sur téléphone.

<img src=".github/assets/telephone.png" alt="L’édition du jour sur téléphone" width="260" />

## API

| Route | Pour |
|---|---|
| `GET /api/editions?kind=&theme=&before=&limit=` | la liste (sans les corps) |
| `GET /api/editions/latest`, `GET /api/editions/day/:date` | un jour : quotidienne, dossiers, jours voisins |
| `GET /api/editions/:id`, `DELETE /api/editions/:id` | une édition |
| `GET /api/settings`, `PUT /api/settings` | les réglages |
| `GET /api/agent/settings` | Journaliste : réglages et sujet prévu aujourd’hui |
| `GET /api/agent/editions?limit=&kind=&theme=` | Journaliste : ses derniers numéros, corps compris (7 par défaut, 30 au plus) |
| `POST /api/agent/editions` | Journaliste : publier (ou remplacer) une édition, 200 Ko au plus |

Les routes `/api/agent/*` demandent `Authorization: Bearer <NEWS_TOKEN>` ; sans `NEWS_TOKEN` (24 caractères au moins), elles répondent 503. Les autres n’ont pas d’authentification : l’accès passe par Pangolin ou le réseau local.

## Lancer

```bash
npm install
NEWS_TOKEN=un-jeton-de-24-caracteres-au-moins npm run dev   # API sur :3300 (PORT)
npm run dev:web
npm test
```

Variables : `PUBLIC_URL`, `NEWS_TOKEN`, `DATA_DIR`. Image publiée sur GHCR par la CI, déployée par la stack Dockhand `news` (port 3300).

// Réglages du premier démarrage : les sujets approfondis et leur jour.
import type { Settings, VideoSettings } from '../shared/types.ts';

/** La veille vidéo : à minuit, 3 vidéos, 2 $ au plus, sur les thèmes de la chaîne AyLabs. */
export const DEFAULT_VIDEO_SETTINGS: VideoSettings = {
  hour: '00:00',
  perNight: 3,
  maxCost: 2,
  topics: ['Home Assistant et domotique', 'homelab et auto-hébergement', 'impression 3D', 'tests de produits tech et maison connectée', 'IA à la maison et vibe coding'],
};

export const DEFAULT_SETTINGS: Settings = {
  hour: '07:00',
  schedule: { lun: 'semaine', mar: 'coach', mer: 'impression-3d', jeu: 'homelab', ven: 'domotique', sam: null, dim: 'maison' },
  themes: [
    {
      id: 'semaine', label: 'Bilan de la semaine', kind: 'qg',
      brief: 'Ce que l’équipe du QG a fait cette semaine : tâches menées à bout, projets qui ont avancé, ce qui a coincé, '
        + 'ce que ça a coûté par agent, et ce qui attend Aymeric. Interroger les agents qui ont le plus travaillé.',
    },
    {
      id: 'coach', label: 'Le Coach : la semaine en profondeur', kind: 'agent', agent: 'coach',
      brief: 'Demander au Coach son rapport approfondi de la semaine : ce qu’il a suivi, les tendances, ce qui va mieux ou moins bien, '
        + 'et ses conseils pour la semaine qui vient.',
    },
    {
      id: 'impression-3d', label: 'Impression 3D', kind: 'veille',
      brief: 'Les nouveautés de l’impression 3D : sorties d’imprimantes et de filaments, vidéos YouTube marquantes, '
        + 'mises à jour des slicers (Bambu Studio, OrcaSlicer, PrusaSlicer, Cura).',
    },
    {
      id: 'homelab', label: 'Homelab, self-hosted et open source', kind: 'veille',
      brief: 'Nouvelles versions des outils auto-hébergés, projets open source qui montent, matériel (mini-PC, NAS, réseau), '
        + 'failles de sécurité à corriger et vidéos marquantes.',
    },
    {
      id: 'domotique', label: 'Domotique', kind: 'veille',
      brief: 'Home Assistant (nouvelle version, nouveautés utiles), Zigbee et Matter, nouveaux produits, vidéos marquantes.',
    },
    {
      id: 'maison', label: 'Ma maison : grand bilan Home Assistant', kind: 'maison',
      brief: 'Le grand bilan de la maison dans Home Assistant : batteries faibles, appareils hors ligne ou indisponibles, '
        + 'automatisations en erreur, mises à jour en attente, et la liste de ce qu’il faut changer ou réparer.',
    },
  ],
  videos: DEFAULT_VIDEO_SETTINGS,
};

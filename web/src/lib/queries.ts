// Données de l'appli : lectures et écritures (react-query).
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { Day, Edition, EditionKind, EditionSummary, Exclusion, ExclusionKind, Podcast, PodcastFeedback, Settings, TeamAgent, Video, VideoRun } from '@shared/types';
import { api } from './api';

/** Le jour le plus récent (sans date) ou un jour donné : quotidienne, dossiers, jours voisins. */
export const useDay = (date: string | null) =>
  useQuery({
    queryKey: ['day', date ?? 'latest'],
    queryFn: () => api<Day>(date ? `/api/editions/day/${date}` : '/api/editions/latest'),
    refetchInterval: date ? false : 5 * 60_000,
  });

export interface EditionFilter { kind?: EditionKind; theme?: string; limit: number }
export const useEditions = (f: EditionFilter) => {
  const qs = new URLSearchParams({ limit: String(f.limit) });
  if (f.kind) qs.set('kind', f.kind);
  if (f.theme) qs.set('theme', f.theme);
  return useQuery({ queryKey: ['editions', f], queryFn: () => api<EditionSummary[]>(`/api/editions?${qs}`), placeholderData: (prev) => prev });
};

/** Les agents du QG (nom, couleur, tenue), pour leur tête dans « Paroles d'agents ». */
export const useTeam = () => useQuery({ queryKey: ['team'], queryFn: () => api<TeamAgent[]>('/api/team'), staleTime: 10 * 60_000 });

/** Le podcast du daily (le dernier seulement, ou null). */
export const usePodcast = () =>
  useQuery({ queryKey: ['podcast'], queryFn: () => api<{ podcast: Podcast | null }>('/api/podcast').then((r) => r.podcast), refetchInterval: 5 * 60_000 });

export const usePodcastFeedback = () =>
  useQuery({ queryKey: ['podcast-feedback'], queryFn: () => api<PodcastFeedback[]>('/api/podcast/feedback') });
export function useAddPodcastFeedback() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (f: { text: string; t: number | null }) => api<PodcastFeedback>('/api/podcast/feedback', 'POST', f),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['podcast-feedback'] }); toast.success('Retour noté : le Journaliste en tiendra compte au prochain podcast'); },
    onError: (e: Error) => toast.error(e.message),
  });
}
export function useDeletePodcastFeedback() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/podcast/feedback/${id}`, 'DELETE'),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['podcast-feedback'] }),
    onError: (e: Error) => toast.error(e.message),
  });
}

export const useSettings = () => useQuery({ queryKey: ['settings'], queryFn: () => api<Settings>('/api/settings') });

export function useSaveSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (s: Settings) => api<Settings>('/api/settings', 'PUT', s),
    onSuccess: (s) => { qc.setQueryData(['settings'], s); toast.success('Réglages enregistrés'); },
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useDeleteEdition() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/editions/${id}`, 'DELETE'),
    onSuccess: () => {
      for (const key of ['day', 'editions']) void qc.invalidateQueries({ queryKey: [key] });
      toast.success('Édition supprimée');
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

/** « Ajouter une tâche » : l'action n° `index` d'une édition part dans Projets. */
export function useAddTask() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, index }: { id: string; index: number }) =>
      api<{ edition: Edition; taskId: string; url: string; created: boolean }>(`/api/editions/${id}/actions/${index}/task`, 'POST'),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['day'] });
      toast.success(r.created ? 'Tâche ajoutée dans Projets' : 'Cette tâche est déjà dans Projets');
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

// ── la veille vidéo ──
/** Les vidéos vues par le Journaliste (et celles demandées), sans l'analyse complète ; rafraîchies tant que l'une attend. */
export const useVideos = () =>
  useQuery({
    queryKey: ['videos'],
    queryFn: () => api<Omit<Video, 'analysis'>[]>('/api/videos?limit=200'),
    refetchInterval: (q) => (q.state.data?.some((v) => v.status === 'pending') ? 30_000 : 5 * 60_000),
  });
export const useVideo = (id: string | null) =>
  useQuery({ queryKey: ['video', id], queryFn: () => api<Video>(`/api/videos/${id}`), enabled: !!id });
export const useVideoRun = () =>
  useQuery({
    queryKey: ['video-run'],
    queryFn: () => api<VideoRun>('/api/videos/run'),
    refetchInterval: (q) => (q.state.data && ['requested', 'running'].includes(q.state.data.status) ? 30_000 : 5 * 60_000),
  });
export const useExclusions = () => useQuery({ queryKey: ['exclusions'], queryFn: () => api<Exclusion[]>('/api/videos/exclusions') });

const invalidateVideos = (qc: ReturnType<typeof useQueryClient>) => {
  for (const key of ['videos', 'video', 'video-run', 'exclusions']) void qc.invalidateQueries({ queryKey: [key] });
};

/** Aymeric colle une vidéo à analyser. */
export function useRequestVideo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: { url: string; note: string }) => api<{ video: Video; created: boolean }>('/api/videos', 'POST', b),
    onSuccess: (r) => {
      invalidateVideos(qc);
      toast.success(r.created ? 'Vidéo envoyée au Journaliste' : r.video.status === 'done' ? 'Déjà analysée' : 'Déjà en attente');
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

/** « Lancer la veille maintenant » (ou l'annuler tant qu'elle n'a pas commencé). */
export function useRunVideos() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (cancel: boolean) => api<VideoRun>('/api/videos/run', cancel ? 'DELETE' : 'POST'),
    onSuccess: (r, cancel) => {
      qc.setQueryData(['video-run'], r);
      toast.success(cancel ? 'Veille annulée' : 'Veille demandée : le Journaliste s’y met dans quelques minutes');
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useDeleteVideo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/videos/${id}`, 'DELETE'),
    onSuccess: () => { invalidateVideos(qc); toast.success('Vidéo retirée'); },
    onError: (e: Error) => toast.error(e.message),
  });
}

/** « Éviter ce créateur » / « Éviter ce type de vidéo ». */
export function useAddExclusion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: { kind: ExclusionKind; value: string; fromVideo?: string | null }) =>
      api<{ exclusion: Exclusion; created: boolean }>('/api/videos/exclusions', 'POST', b),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['exclusions'] });
      toast.success(r.created ? `Le Journaliste évitera « ${r.exclusion.value} »` : `« ${r.exclusion.value} » est déjà évité`);
    },
    onError: (e: Error) => toast.error(e.message),
  });
}
export function useDeleteExclusion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/videos/exclusions/${id}`, 'DELETE'),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['exclusions'] }); toast.success('Ce n’est plus évité'); },
    onError: (e: Error) => toast.error(e.message),
  });
}

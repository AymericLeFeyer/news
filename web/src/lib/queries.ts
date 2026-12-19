// Données de l'appli : lectures et écritures (react-query).
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { Day, Edition, EditionKind, EditionSummary, Settings, TeamAgent } from '@shared/types';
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

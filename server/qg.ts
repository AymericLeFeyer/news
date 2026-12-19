// L'équipe du QG : nom, couleur et tenue de chaque agent, pour dessiner sa tête à côté de ses paroles.
// Lue dans `GET <QG_URL>/api/team` (réseau local, sans Pangolin), gardée 10 minutes. QG injoignable : la dernière
// équipe connue, ou une liste vide (l'interface montre alors l'initiale de l'agent).
import { QG_URL } from './config.ts';
import type { Look, TeamAgent } from '../shared/types.ts';

const TTL = 10 * 60_000;
let cache: { at: number; agents: TeamAgent[] } | null = null;

export async function team(): Promise<TeamAgent[]> {
  if (cache && Date.now() - cache.at < TTL) return cache.agents;
  try {
    const res = await fetch(`${QG_URL}/api/team`, { signal: AbortSignal.timeout(3_000) });
    if (!res.ok) throw new Error(`QG : erreur ${res.status}`);
    const data = (await res.json()) as { agents?: { id?: unknown; name?: unknown; color?: unknown; look?: unknown }[] };
    const agents = (data.agents ?? [])
      .filter((a) => typeof a.id === 'string' && typeof a.name === 'string' && typeof a.color === 'string')
      .map((a) => ({ id: a.id as string, name: a.name as string, color: a.color as string, ...(a.look && typeof a.look === 'object' ? { look: a.look as Look } : {}) }));
    cache = { at: Date.now(), agents };
  } catch (e) {
    console.warn(`Équipe du QG injoignable (${QG_URL}) : ${(e as Error).message}`);
    // on réessaie dans une minute, pas à chaque page
    cache = { at: Date.now() - TTL + 60_000, agents: cache?.agents ?? [] };
  }
  return cache.agents;
}

// Une édition en grand : en-tête, chiffres clés, corps, paroles d'agents, sources.
import { useState } from 'react';
import { Bot, Building2, ExternalLink, Home, Newspaper, Telescope, Trash2, type LucideIcon } from 'lucide-react';
import { Panel, Stat, fmt } from 'vibe-design';
import type { Edition, Settings, ThemeKind } from '@shared/types';
import { useDeleteEdition } from '@/lib/queries';
import { Markdown } from './Markdown';

export const KIND_ICON: Record<ThemeKind, LucideIcon> = { qg: Building2, agent: Bot, veille: Telescope, maison: Home };

/** Libellé et icône du sujet d'une édition (le sujet a pu être supprimé des réglages : on garde son id). */
export function themeInfo(id: string | null, settings?: Settings): { label: string; icon: LucideIcon } {
  if (!id) return { label: 'Quotidienne', icon: Newspaper };
  const t = settings?.themes.find((x) => x.id === id);
  return { label: t?.label ?? id, icon: t ? KIND_ICON[t.kind] : Telescope };
}

export const money = (n: number) => `${fmt(n, n > 0 && n < 10 ? 2 : 0)} $`;

export function EditionView({ e, settings }: { e: Edition; settings?: Settings }) {
  const { label, icon: Icon } = themeInfo(e.theme, settings);
  const dossier = e.kind === 'theme';
  const aside = e.interviews.length > 0 || e.sources.length > 0;
  return (
    <article id={e.id} className="flex scroll-mt-20 flex-col gap-4">
      <header className="panel flex flex-col gap-2 p-5 md:p-6">
        <div className="flex flex-wrap items-center gap-2">
          <span className={dossier ? 'chip border-hud/40 bg-hud/10 text-hud' : 'chip border-line text-muted'}><Icon size={12} /> {dossier ? `Dossier · ${label}` : 'L’édition du jour'}</span>
          {e.cost > 0 && <span className="label ml-auto" title="Ce qu’a coûté l’édition">coût {money(e.cost)}</span>}
        </div>
        <h2 className="font-display text-2xl leading-tight font-semibold text-text md:text-3xl">{e.title}</h2>
        {e.summary && <p className="max-w-[75ch] text-[15px] leading-relaxed text-text/85">{e.summary}</p>}
      </header>

      {e.kpis.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {e.kpis.map((k, i) => <Stat key={i} label={k.label} value={k.value} sub={k.hint} />)}
        </div>
      )}

      <div className={aside ? 'grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]' : 'grid gap-4'}>
        {e.body.trim()
          ? <Panel><Markdown text={e.body} className="max-w-[72ch] text-[15px]" /></Panel>
          : <Panel><p className="text-sm text-muted">Pas de texte pour cette édition.</p></Panel>}
        {aside && (
          <div className="flex flex-col gap-4">
            {e.interviews.length > 0 && (
              <Panel title="Paroles d’agents">
                <div className="flex flex-col gap-3">
                  {e.interviews.map((it, i) => (
                    <figure key={i} className="rounded-lg border border-line bg-panel-2/60 p-3">
                      <figcaption className="mb-1.5 flex items-center gap-2">
                        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-hud/15 font-mono text-xs text-hud">{it.name.replace(/^(le|la|l’|l')\s*/i, '').charAt(0).toUpperCase()}</span>
                        <span className="min-w-0 truncate text-sm font-semibold text-text">{it.name}</span>
                      </figcaption>
                      <blockquote className="text-sm leading-relaxed whitespace-pre-line text-text/85">« {it.text} »</blockquote>
                    </figure>
                  ))}
                </div>
              </Panel>
            )}
            {e.sources.length > 0 && (
              <Panel title="Sources">
                <ul className="flex flex-col gap-2">
                  {e.sources.map((s, i) => (
                    <li key={i}>
                      <a href={s.url} target="_blank" rel="noopener noreferrer" className="group flex items-start gap-2 text-sm text-text/90 hover:text-hud">
                        <ExternalLink size={13} className="mt-0.5 shrink-0 text-muted group-hover:text-hud" />
                        <span className="min-w-0">{s.title}<span className="block truncate text-[11px] text-muted">{hostOf(s.url)}</span></span>
                      </a>
                    </li>
                  ))}
                </ul>
              </Panel>
            )}
          </div>
        )}
      </div>
      <DeleteEdition e={e} />
    </article>
  );
}

const hostOf = (url: string) => { try { return new URL(url).host.replace(/^www\./, ''); } catch { return url; } };

/** Suppression en deux temps : « Supprimer », puis « Oui, supprimer ». */
function DeleteEdition({ e }: { e: Edition }) {
  const remove = useDeleteEdition();
  const [ask, setAsk] = useState(false);
  return (
    <div className="flex flex-wrap items-center justify-end gap-2 text-xs text-muted">
      {ask ? (
        <>
          <span>Supprimer « {e.title} » ? Le Journaliste ne la renverra pas tout seul.</span>
          <button type="button" className="btn" onClick={() => setAsk(false)}>Annuler</button>
          <button type="button" className="btn border-bad/50 text-bad hover:bg-bad/10" disabled={remove.isPending} onClick={() => remove.mutate(e.id)}><Trash2 size={13} /> Oui, supprimer</button>
        </>
      ) : (
        <button type="button" className="btn opacity-70 hover:opacity-100" onClick={() => setAsk(true)}><Trash2 size={13} /> Supprimer cette édition</button>
      )}
    </div>
  );
}

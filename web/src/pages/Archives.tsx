// Archives : toutes les éditions par date, filtrées (quotidiennes, dossiers, un sujet).
import { useState } from 'react';
import { Link } from 'react-router';
import { Empty, PageHeader, Panel, Segmented, dayLabel } from 'vibe-design';
import type { EditionKind, EditionSummary } from '@shared/types';
import { useEditions, useSettings } from '@/lib/queries';
import { money, themeInfo } from '@/components/EditionView';

type Filter = 'all' | EditionKind;
const PAGE = 60;

export function Archives() {
  const [kind, setKind] = useState<Filter>('all');
  const [theme, setTheme] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const { data: settings } = useSettings();
  const filter = { kind: kind === 'all' ? undefined : kind, theme: kind !== 'daily' && theme ? theme : undefined, limit };
  const { data: editions, isFetching } = useEditions(filter);

  const months = new Map<string, EditionSummary[]>();
  for (const e of editions ?? []) {
    const m = e.date.slice(0, 7);
    months.set(m, [...(months.get(m) ?? []), e]);
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHeader kicker="News" title="Archives" right={
        <>
          <Segmented label="Type d’édition" value={kind} onChange={(v) => { setKind(v); setLimit(PAGE); }}
            options={[{ value: 'all', label: 'Tout' }, { value: 'daily', label: 'Quotidiennes' }, { value: 'theme', label: 'Dossiers' }]} />
          {kind !== 'daily' && (
            <select value={theme} onChange={(e) => { setTheme(e.target.value); setLimit(PAGE); }} aria-label="Sujet"
              className="h-8 w-auto max-w-56 rounded-md border border-line bg-panel px-2 text-xs text-text outline-none focus:border-hud/60">
              <option value="">Tous les sujets</option>
              {settings?.themes.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
          )}
        </>
      } />

      {!editions ? <Empty>Chargement…</Empty> : editions.length === 0 ? <Empty>Aucune édition pour ce filtre.</Empty> : (
        <>
          {[...months].map(([m, list]) => (
            <Panel key={m} title={monthLabel(m)} right={<span className="label">{list.length}</span>}>
              <ul className="-my-1 flex flex-col divide-y divide-line">
                {list.map((e) => {
                  const { label, icon: Icon } = themeInfo(e.theme, settings);
                  return (
                    <li key={e.id}>
                      <Link to={`/?jour=${e.date}${e.kind === 'theme' ? `#${e.id}` : ''}`} className="group flex gap-3 py-2.5">
                        <span className="num w-16 shrink-0 pt-0.5 text-xs text-muted first-letter:uppercase">{dayLabel(e.date, { weekday: 'short', day: 'numeric' })}</span>
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span className={e.kind === 'theme' ? 'chip border-hud/40 text-hud' : 'chip border-line text-muted'}><Icon size={11} /> {label}</span>
                            <span className="min-w-0 font-semibold text-text group-hover:text-hud">{e.title}</span>
                          </span>
                          {e.summary && <span className="mt-1 line-clamp-2 block text-[13px] text-muted">{e.summary}</span>}
                        </span>
                        {e.cost > 0 && <span className="num hidden shrink-0 pt-0.5 text-xs text-muted sm:block">{money(e.cost)}</span>}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </Panel>
          ))}
          {editions.length >= limit && limit < 500 && (
            <button type="button" className="btn self-center" disabled={isFetching} onClick={() => setLimit((l) => Math.min(500, l + PAGE))}>
              {isFetching ? 'Chargement…' : 'Plus ancien'}
            </button>
          )}
        </>
      )}
    </div>
  );
}

const monthLabel = (m: string) => {
  const s = new Date(`${m}-01T12:00:00Z`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return s.charAt(0).toUpperCase() + s.slice(1);
};

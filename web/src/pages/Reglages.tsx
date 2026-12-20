// Réglages : heure de parution, sujet approfondi de chaque jour, liste des sujets. Sauvegarde explicite.
import { useEffect, useState } from 'react';
import { Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import { Empty, Notice, PageHeader, Panel, ThemePicker } from 'vibe-design';
import { THEME_KINDS, THEME_KIND_HINT, THEME_KIND_LABEL, WEEKDAYS, WEEKDAY_LABEL, type Settings, type Theme, type ThemeKind } from '@shared/types';
import { useSaveSettings, useSettings } from '@/lib/queries';
import { KIND_ICON } from '@/components/EditionView';

const field = 'w-full rounded-md border border-line bg-panel-2 px-2.5 text-sm text-text outline-none focus:border-hud/60';
const slugify = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

export function Reglages() {
  const { data } = useSettings();
  const save = useSaveSettings();
  const [draft, setDraft] = useState<Settings | null>(null);
  // sujets créés pendant cette visite : leur identifiant suit le libellé tant qu'on ne l'a pas touché
  const [fresh, setFresh] = useState<Record<number, boolean>>({});
  const dirty = !!draft && !!data && JSON.stringify(draft) !== JSON.stringify(data);

  useEffect(() => { if (data && !dirty) setDraft(structuredClone(data)); }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!draft) return <Empty>Chargement…</Empty>;

  const set = (patch: Partial<Settings>) => setDraft({ ...draft, ...patch });
  const setTheme = (i: number, patch: Partial<Theme>) => set({ themes: draft.themes.map((t, j) => (j === i ? { ...t, ...patch } : t)) });
  const plannedOn = (id: string) => WEEKDAYS.filter((d) => draft.schedule[d] === id);
  const ids = draft.themes.map((t) => t.id);
  const problems = [
    ...draft.themes.filter((t) => !t.label.trim()).map(() => 'Un sujet n’a pas de libellé.'),
    ...draft.themes.filter((t) => !/^[a-z0-9-]+$/.test(t.id)).map((t) => `Identifiant invalide : « ${t.id} » (minuscules, chiffres, tirets).`),
    ...ids.filter((id, i) => ids.indexOf(id) !== i).map((id) => `Deux sujets ont l’identifiant « ${id} ».`),
    ...(!Number.isInteger(draft.videos.perNight) || draft.videos.perNight < 1 || draft.videos.perNight > 10 ? ['Veille vidéo : de 1 à 10 vidéos par nuit.'] : []),
    ...(!(draft.videos.maxCost >= 0.1 && draft.videos.maxCost <= 20) ? ['Veille vidéo : plafond entre 0,10 $ et 20 $.'] : []),
    ...draft.themes.filter((t) => t.kind === 'agent' && !t.agent).map((t) => `« ${t.label || t.id} » : quel agent interroger ?`),
  ];

  const addTheme = () => {
    setFresh({ ...fresh, [draft.themes.length]: true });
    set({ themes: [...draft.themes, { id: '', label: '', kind: 'veille', brief: '' }] });
  };
  const removeTheme = (i: number) => {
    const next: Record<number, boolean> = {};
    for (const [k, v] of Object.entries(fresh)) { const n = Number(k); if (n !== i) next[n > i ? n - 1 : n] = v; }
    setFresh(next);
    set({ themes: draft.themes.filter((_, j) => j !== i) });
  };
  const submit = () => save.mutate({ ...draft, videos: { ...draft.videos, topics: draft.videos.topics.map((t) => t.trim()).filter(Boolean) } }, { onSuccess: (s) => { setDraft(structuredClone(s)); setFresh({}); } });

  const actions = (
    <>
      {dirty && <button type="button" className="btn" onClick={() => { setDraft(structuredClone(data!)); setFresh({}); }}><RotateCcw size={13} /> Annuler</button>}
      <button type="button" className="btn btn-primary" disabled={!dirty || problems.length > 0 || save.isPending} onClick={submit}>
        <Save size={13} /> {save.isPending ? 'Enregistrement…' : 'Enregistrer'}
      </button>
    </>
  );

  return (
    <div className="flex flex-col gap-5 pb-4">
      <PageHeader kicker="News" title="Réglages" right={actions} />
      {dirty && <Notice tone="warn">Modifications pas encore enregistrées.</Notice>}
      {problems.length > 0 && <Notice tone="warn">{problems[0]}</Notice>}

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Parution">
          <label className="flex items-center justify-between gap-3 text-sm">
            <span>
              <span className="block text-text">Heure de parution</span>
              <span className="text-xs text-muted">Le Journaliste publie l’édition du jour vers cette heure-là.</span>
            </span>
            <input type="time" value={draft.hour} onChange={(e) => set({ hour: e.target.value })} required className={`${field} h-9 w-28 font-mono`} />
          </label>
        </Panel>
        <Panel title="Affichage">
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="text-text">Thème</span>
            <ThemePicker />
          </div>
        </Panel>
      </div>

      <Panel title="Le dossier de chaque jour">
        <p className="mb-3 text-xs text-muted">En plus de l’édition quotidienne, le Journaliste approfondit un sujet par jour.</p>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {WEEKDAYS.map((d) => (
            <label key={d} className="flex flex-col gap-1">
              <span className="label">{WEEKDAY_LABEL[d]}</span>
              <select value={draft.schedule[d] ?? ''} className={`${field} h-9`}
                onChange={(e) => set({ schedule: { ...draft.schedule, [d]: e.target.value || null } })}>
                <option value="">— rien —</option>
                {draft.themes.filter((t) => t.id && t.label).map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
            </label>
          ))}
        </div>
      </Panel>

      <Panel title="Les sujets" right={<button type="button" className="btn" onClick={addTheme}><Plus size={13} /> Ajouter un sujet</button>}>
        <div className="flex flex-col gap-3">
          {draft.themes.length === 0 && <Empty>Aucun sujet : ajoute-en un pour le planifier.</Empty>}
          {draft.themes.map((t, i) => {
            const days = plannedOn(t.id);
            const Icon = KIND_ICON[t.kind];
            const isNew = !!fresh[i] || !data?.themes.some((x) => x.id === t.id);
            return (
              <div key={i} className="rounded-lg border border-line bg-panel-2/40 p-3">
                <div className="mb-2 flex items-center gap-2">
                  <Icon size={15} className="shrink-0 text-hud" />
                  <span className="min-w-0 truncate text-sm font-semibold text-text">{t.label || 'Nouveau sujet'}</span>
                  <span className="label ml-auto shrink-0">{days.length ? days.map((d) => WEEKDAY_LABEL[d].slice(0, 3).toLowerCase()).join(' · ') : 'pas planifié'}</span>
                  <button type="button" className="btn !px-2" disabled={days.length > 0} onClick={() => removeTheme(i)}
                    title={days.length ? 'Planifié : retire-le d’abord du planning' : 'Supprimer ce sujet'} aria-label="Supprimer ce sujet">
                    <Trash2 size={13} />
                  </button>
                </div>
                <div className="grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
                  <label className="flex flex-col gap-1">
                    <span className="label">Libellé</span>
                    <input value={t.label} maxLength={80} className={`${field} h-9`} placeholder="Ex. : Impression 3D"
                      onChange={(e) => setTheme(i, { label: e.target.value, ...(fresh[i] ? { id: slugify(e.target.value) } : {}) })} />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="label">Type</span>
                    <select value={t.kind} className={`${field} h-9`} title={THEME_KIND_HINT[t.kind]}
                      onChange={(e) => {
                        const kind = e.target.value as ThemeKind;
                        const { agent, ...rest } = t;
                        setTheme(i, kind === 'agent' ? { kind, agent: agent ?? '' } : { ...rest, kind, agent: undefined });
                      }}>
                      {THEME_KINDS.map((k) => <option key={k} value={k}>{THEME_KIND_LABEL[k]}</option>)}
                    </select>
                  </label>
                  {t.kind === 'agent' ? (
                    <label className="flex flex-col gap-1">
                      <span className="label">Agent du QG</span>
                      <input value={t.agent ?? ''} maxLength={40} className={`${field} h-9 font-mono`} placeholder="coach"
                        onChange={(e) => setTheme(i, { agent: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })} />
                    </label>
                  ) : (
                    <label className="flex flex-col gap-1">
                      <span className="label">Identifiant</span>
                      <input value={t.id} maxLength={40} disabled={!isNew} className={`${field} h-9 font-mono disabled:opacity-60`}
                        title={isNew ? 'Minuscules, chiffres et tirets' : 'Fixé : les archives y renvoient'}
                        onChange={(e) => { setFresh({ ...fresh, [i]: false }); setTheme(i, { id: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') }); }} />
                    </label>
                  )}
                </div>
                <label className="mt-2 flex flex-col gap-1">
                  <span className="label">Ce que le Journaliste doit creuser</span>
                  <textarea value={t.brief} maxLength={4000} rows={2} className={`${field} resize-y py-2 leading-relaxed`}
                    placeholder="Ex. : sorties d’imprimantes et de filaments, vidéos marquantes, mises à jour des slicers"
                    onChange={(e) => setTheme(i, { brief: e.target.value })} />
                </label>
                <p className="mt-1 text-[11px] text-muted">{THEME_KIND_HINT[t.kind]}{t.kind === 'agent' && <> · identifiant <code className="font-mono">{t.id || '…'}</code></>}</p>
              </div>
            );
          })}
        </div>
      </Panel>

      <Panel title="La veille vidéo">
        <p className="mb-3 text-xs text-muted">
          Chaque nuit, le Journaliste cherche des vidéos YouTube sur ces thèmes (toutes chaînes, sans ce qui est « À éviter » dans l’onglet Vidéos),
          lit leurs chiffres publics et leurs commentaires, et en écrit l’analyse.
        </p>
        <div className="grid gap-2 sm:grid-cols-3">
          <label className="flex flex-col gap-1">
            <span className="label">Heure</span>
            <input type="time" value={draft.videos.hour} required className={`${field} h-9 font-mono`}
              onChange={(e) => set({ videos: { ...draft.videos, hour: e.target.value } })} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="label">Vidéos par nuit</span>
            <input type="number" min={1} max={10} value={draft.videos.perNight} className={`${field} h-9 font-mono`}
              onChange={(e) => set({ videos: { ...draft.videos, perNight: Number(e.target.value) } })} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="label">Plafond par veille ($)</span>
            <input type="number" min={0.1} max={20} step={0.1} value={draft.videos.maxCost} className={`${field} h-9 font-mono`}
              onChange={(e) => set({ videos: { ...draft.videos, maxCost: Number(e.target.value) } })} />
          </label>
        </div>
        <label className="mt-2 flex flex-col gap-1">
          <span className="label">Thèmes cherchés (un par ligne)</span>
          <textarea value={draft.videos.topics.join('\n')} rows={5} className={`${field} resize-y py-2 leading-relaxed`}
            onChange={(e) => set({ videos: { ...draft.videos, topics: e.target.value.split('\n') } })} />
        </label>
      </Panel>

      <Panel title="Le Journaliste">
        <p className="text-xs leading-relaxed text-muted">
          L’agent Journaliste du QG lit ces réglages (<code className="font-mono text-text/80">GET /api/agent/settings</code>) et publie chaque
          édition (<code className="font-mono text-text/80">POST /api/agent/editions</code>), avec le jeton <code className="font-mono text-text/80">NEWS_TOKEN</code> de la stack.
        </p>
      </Panel>
    </div>
  );
}

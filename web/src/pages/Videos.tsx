// Vidéos : la veille YouTube du Journaliste (la nuit, ou tout de suite à la demande). La liste avec un bref bilan,
// l'analyse complète au clic (?video=<id>), une vidéo à faire analyser, et ce qu'il doit éviter (créateur, type de vidéo).
import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import { Ban, ExternalLink, Lightbulb, Loader2, Play, Plus, Trash2, UserX, X } from 'lucide-react';
import { Empty, Notice, PageHeader, Panel, ago, fmt } from 'vibe-design';
import { EXCLUSION_KIND_LABEL, type ExclusionKind, type Video, type VideoRun } from '@shared/types';
import {
  useAddExclusion, useDeleteExclusion, useDeleteVideo, useExclusions, useRequestVideo, useRunVideos, useSettings, useVideo, useVideoRun, useVideos,
} from '@/lib/queries';
import { Markdown } from '@/components/Markdown';
import { money } from '@/components/EditionView';

type Listed = Omit<Video, 'analysis'>;
const field = 'w-full rounded-md border border-line bg-panel-2 px-2.5 text-sm text-text outline-none focus:border-hud/60';
const thumb = (id: string) => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
const count = (n: number | null) => (n == null ? null : n >= 1e6 ? `${fmt(n / 1e6, 1)} M` : n >= 1e4 ? `${fmt(n / 1e3, 0)} k` : fmt(n, 0));

export function Videos() {
  const [params, setParams] = useSearchParams();
  const selected = params.get('video');
  const select = (id: string | null) => setParams(id ? { video: id } : {}, { replace: false });
  const { data: videos } = useVideos();
  const { data: settings } = useSettings();
  const s = settings?.videos;

  return (
    <div className="flex flex-col gap-5 pb-4">
      <PageHeader kicker="La veille du Journaliste" title="Vidéos" right={<RunButton />} />
      <RunNotice />

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-3">
          {!videos ? <Empty>Chargement…</Empty> : videos.length === 0 ? (
            <Empty>
              Aucune vidéo pour l’instant. Le Journaliste en regarde {s?.perNight ?? 3} chaque nuit vers {s?.hour ?? '00:00'} ;
              colle une adresse à droite pour en faire analyser une tout de suite.
            </Empty>
          ) : videos.map((v) => (
            <VideoCard key={v.id} v={v} open={selected === v.id} onToggle={() => select(selected === v.id ? null : v.id)} />
          ))}
        </div>
        <aside className="flex flex-col gap-4">
          <RequestForm />
          <Formats videos={videos ?? []} />
          <Exclusions />
        </aside>
      </div>
    </div>
  );
}

function RunButton() {
  const { data: run } = useVideoRun();
  const go = useRunVideos();
  if (run?.status === 'running') return <span className="btn pointer-events-none opacity-80"><Loader2 size={13} className="animate-spin" /> Veille en cours…</span>;
  if (run?.status === 'requested') {
    return <button type="button" className="btn" disabled={go.isPending} onClick={() => go.mutate(true)}><X size={13} /> Annuler la veille demandée</button>;
  }
  return (
    <button type="button" className="btn btn-primary" disabled={!run || go.isPending} onClick={() => go.mutate(false)}
      title="Le Journaliste fait sa veille de la nuit tout de suite">
      <Play size={13} /> Lancer la veille maintenant
    </button>
  );
}

function RunNotice() {
  const { data: run } = useVideoRun();
  if (!run) return null;
  const text = runText(run);
  return text ? <Notice tone={run.status === 'failed' ? 'warn' : 'info'}>{text}</Notice> : null;
}

function runText(r: VideoRun): string | null {
  const when = (iso: string | null) => (iso ? ago(Date.parse(iso)) : '');
  if (r.status === 'requested') return `Veille demandée ${when(r.requestedAt)} : le Journaliste la prend dans quelques minutes.`;
  if (r.status === 'running') return `Le Journaliste regarde des vidéos (commencé ${when(r.startedAt)})…`;
  if (r.status === 'idle' || !r.finishedAt) return null;
  const what = r.trigger === 'request' ? 'Dernière analyse demandée' : r.trigger === 'manual' ? 'Dernière veille (demandée)' : 'Dernière veille de nuit';
  if (r.status === 'failed') return `${what} ${when(r.finishedAt)} : échec${r.note ? ` — ${r.note}` : ''}.`;
  return `${what} ${when(r.finishedAt)} : ${r.count} vidéo${r.count > 1 ? 's' : ''}${r.cost > 0 ? `, ${money(r.cost)}` : ''}${r.note ? ` — ${r.note}` : ''}.`;
}

function VideoCard({ v, open, onToggle }: { v: Listed; open: boolean; onToggle: () => void }) {
  const stats = [
    count(v.stats.views) && `${count(v.stats.views)} vues`,
    count(v.stats.likes) && `${count(v.stats.likes)} j’aime`,
    count(v.stats.comments) && `${count(v.stats.comments)} commentaires`,
  ].filter(Boolean).join(' · ');
  return (
    <article className={`panel overflow-hidden ${open ? 'border-hud/50' : ''}`}>
      <button type="button" onClick={onToggle} aria-expanded={open} className="group flex w-full gap-3 p-3 text-left">
        <img src={thumb(v.youtubeId)} alt="" loading="lazy" referrerPolicy="no-referrer"
          className="aspect-video w-28 shrink-0 rounded-md border border-line bg-panel-2 object-cover sm:w-40" />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-1.5">
            {v.status === 'pending' && <span className="chip border-warn/40 text-warn"><Loader2 size={11} className="animate-spin" /> en attente</span>}
            {v.status === 'failed' && <span className="chip border-bad/40 text-bad">analyse ratée</span>}
            {v.source === 'manual' && <span className="chip border-hud/40 text-hud">demandée</span>}
            {v.format && <span className="chip border-line text-muted">{v.format}</span>}
            {v.topic && <span className="chip border-line text-muted">{v.topic}</span>}
          </span>
          <span className="mt-1 block break-words font-semibold leading-snug text-text [overflow-wrap:anywhere] group-hover:text-hud">{v.title || v.url}</span>
          <span className="mt-0.5 block truncate text-xs text-muted">
            {[v.channel, count(v.stats.subscribers) && `${count(v.stats.subscribers)} abonnés`, v.duration, v.publishedAt].filter(Boolean).join(' · ')}
          </span>
          {stats && <span className="num mt-0.5 block text-xs text-muted">{stats}</span>}
          {v.status === 'done' && v.summary && <span className={`mt-1.5 block text-[13px] leading-relaxed text-text/85 ${open ? '' : 'line-clamp-3'}`}>{v.summary}</span>}
          {v.status === 'pending' && <span className="mt-1.5 block text-[13px] text-muted">{v.note ? `Ta question : ${v.note}` : 'Le Journaliste la regarde dans les minutes qui viennent.'}</span>}
          {v.status === 'failed' && <span className="mt-1.5 block text-[13px] text-bad">{v.error}</span>}
        </span>
      </button>
      {open && <VideoDetail v={v} />}
    </article>
  );
}

function VideoDetail({ v }: { v: Listed }) {
  const { data: full } = useVideo(v.status === 'done' ? v.id : null);
  const exclude = useAddExclusion();
  const del = useDeleteVideo();
  const [kind, setKind] = useState('');
  const avoidType = (e: FormEvent) => { e.preventDefault(); if (kind.trim()) exclude.mutate({ kind: 'topic', value: kind.trim(), fromVideo: v.id }, { onSuccess: () => setKind('') }); };
  return (
    <div className="flex flex-col gap-4 border-t border-line p-4">
      {v.status === 'done' && (
        <>
          {!full ? <p className="text-sm text-muted">Chargement de l’analyse…</p> : full.analysis.trim()
            ? <Markdown text={full.analysis} className="max-w-[72ch] text-[15px]" />
            : <p className="text-sm text-muted">Pas d’analyse détaillée.</p>}
          {v.takeaways.length > 0 && (
            <section>
              <h3 className="label mb-1.5">Ce qui marche</h3>
              <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-text/90">{v.takeaways.map((t, i) => <li key={i}>{t}</li>)}</ul>
            </section>
          )}
          {v.audience && (
            <section>
              <h3 className="label mb-1.5">Les commentaires</h3>
              <p className="text-sm leading-relaxed whitespace-pre-line text-text/85">{v.audience}</p>
            </section>
          )}
          {v.idea && (
            <section className="rounded-lg border border-hud/30 bg-hud/5 p-3">
              <h3 className="label mb-1 flex items-center gap-1.5 text-hud"><Lightbulb size={12} /> Une idée pour AyLabs</h3>
              <p className="text-sm leading-relaxed text-text/90">{v.idea}</p>
            </section>
          )}
        </>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <a href={v.url} target="_blank" rel="noopener noreferrer" className="btn"><ExternalLink size={13} /> Voir sur YouTube</a>
        {v.channel && (
          <button type="button" className="btn" disabled={exclude.isPending} title="Le Journaliste ne regardera plus ses vidéos"
            onClick={() => exclude.mutate({ kind: 'channel', value: v.channel, fromVideo: v.id })}>
            <UserX size={13} /> Éviter ce créateur
          </button>
        )}
        <form onSubmit={avoidType} className="flex items-center gap-1.5">
          <input value={kind} onChange={(e) => setKind(e.target.value)} maxLength={200} aria-label="Type de vidéo à éviter"
            placeholder="Éviter ce type…" className={`${field} h-8 w-52 text-xs`}
            onFocus={() => { if (!kind) setKind([v.format, v.topic].filter(Boolean).join(' · ')); }} />
          <button type="submit" className="btn !px-2" disabled={!kind.trim() || exclude.isPending} aria-label="Éviter ce type de vidéo" title="Éviter ce type de vidéo">
            <Ban size={13} />
          </button>
        </form>
        <button type="button" className="btn ml-auto !px-2" disabled={del.isPending} aria-label="Retirer cette vidéo" title="Retirer cette vidéo"
          onClick={() => { if (confirm('Retirer cette vidéo et son analyse ?')) del.mutate(v.id); }}>
          <Trash2 size={13} />
        </button>
      </div>
      {v.cost > 0 && <p className="label">analyse {money(v.cost)}{v.analyzedAt ? ` · ${ago(Date.parse(v.analyzedAt))}` : ''}</p>}
    </div>
  );
}

function RequestForm() {
  const [url, setUrl] = useState('');
  const [note, setNote] = useState('');
  const req = useRequestVideo();
  const submit = (e: FormEvent) => { e.preventDefault(); req.mutate({ url, note }, { onSuccess: () => { setUrl(''); setNote(''); } }); };
  return (
    <Panel title="Faire analyser une vidéo">
      <form onSubmit={submit} className="flex flex-col gap-2">
        <input value={url} onChange={(e) => setUrl(e.target.value)} required maxLength={2000} inputMode="url"
          placeholder="https://www.youtube.com/watch?v=…" aria-label="Adresse de la vidéo YouTube" className={`${field} h-9`} />
        <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} rows={2} aria-label="Ce que tu veux savoir"
          placeholder="Facultatif : ce que tu veux savoir (le format, l’accroche…)" className={`${field} resize-y py-2 leading-relaxed`} />
        <button type="submit" className="btn btn-primary self-end" disabled={!url.trim() || req.isPending}><Plus size={13} /> Analyser</button>
      </form>
    </Panel>
  );
}

/** Les formats vus : combien de vidéos, et leurs vues médianes. */
function Formats({ videos }: { videos: Listed[] }) {
  const by = new Map<string, number[]>();
  for (const v of videos) if (v.status === 'done' && v.format) by.set(v.format, [...(by.get(v.format) ?? []), v.stats.views ?? -1]);
  if (!by.size) return null;
  const median = (l: number[]) => { const s = l.filter((n) => n >= 0).sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)]! : null; };
  const rows = [...by].map(([f, l]) => ({ f, n: l.length, m: median(l) })).sort((a, b) => (b.m ?? -1) - (a.m ?? -1));
  return (
    <Panel title="Les formats vus">
      <ul className="-my-1 flex flex-col divide-y divide-line text-sm">
        {rows.map((r) => (
          <li key={r.f} className="flex items-baseline gap-2 py-1.5">
            <span className="min-w-0 flex-1 truncate text-text">{r.f}</span>
            <span className="num shrink-0 text-xs text-muted">{r.n} vidéo{r.n > 1 ? 's' : ''}{r.m != null ? ` · ${count(r.m)} vues méd.` : ''}</span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function Exclusions() {
  const { data: list } = useExclusions();
  const add = useAddExclusion();
  const del = useDeleteExclusion();
  const [kind, setKind] = useState<ExclusionKind>('topic');
  const [value, setValue] = useState('');
  const submit = (e: FormEvent) => { e.preventDefault(); add.mutate({ kind, value: value.trim() }, { onSuccess: () => setValue('') }); };
  return (
    <Panel title="À éviter">
      <p className="mb-2 text-xs text-muted">Le Journaliste ne choisit plus ces créateurs ni ces types de vidéos, dès la nuit suivante.</p>
      {list && list.length > 0 && (
        <ul className="mb-3 flex flex-col gap-1.5">
          {list.map((x) => (
            <li key={x.id} className="flex items-center gap-2 text-sm">
              <span className="chip shrink-0 border-line text-muted">{EXCLUSION_KIND_LABEL[x.kind]}</span>
              <span className="min-w-0 flex-1 truncate text-text" title={x.value}>{x.value}</span>
              <button type="button" className="btn !px-1.5" disabled={del.isPending} onClick={() => del.mutate(x.id)}
                aria-label={`Ne plus éviter ${x.value}`} title="Ne plus éviter"><X size={12} /></button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={submit} className="flex gap-1.5">
        <select value={kind} onChange={(e) => setKind(e.target.value as ExclusionKind)} aria-label="Quoi éviter" className={`${field} h-8 !w-auto shrink-0 text-xs`}>
          <option value="topic">Type</option>
          <option value="channel">Créateur</option>
        </select>
        <input value={value} onChange={(e) => setValue(e.target.value)} maxLength={200} aria-label="À éviter"
          placeholder={kind === 'channel' ? 'Nom de la chaîne' : 'Ex. : unboxing, shorts'} className={`${field} h-8 !w-0 min-w-0 flex-1 text-xs`} />
        <button type="submit" className="btn !px-2" disabled={!value.trim() || add.isPending} aria-label="Ajouter"><Plus size={13} /></button>
      </form>
    </Panel>
  );
}

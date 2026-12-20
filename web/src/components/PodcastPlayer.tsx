// Le podcast du daily en vidéo : les chefs donnent leur récap à tour de rôle. Un chapitre par prise de parole (sa tête,
// son nom) : un clic y saute, celui qui parle est surligné. Seule la dernière vidéo existe (le Journaliste la remplace).
// Dessous, les retours d'Aymeric (notés au moment de la vidéo) : le Journaliste les relit avant chaque podcast suivant.
import { useRef, useState } from 'react';
import { Check, Clapperboard, MessageSquarePlus, Trash2 } from 'lucide-react';
import { Panel, dayLabel } from 'vibe-design';
import type { Podcast } from '@shared/types';
import { useAddPodcastFeedback, useDeletePodcastFeedback, usePodcastFeedback, useTeam } from '@/lib/queries';
import { Avatar } from './Avatar';

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function PodcastPlayer({ p }: { p: Podcast }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [now, setNow] = useState(0);
  const team = useTeam().data;
  const current = p.chapters.reduce((k, c, i) => (c.t <= now + 0.05 ? i : k), -1);
  const jump = (t: number) => {
    const v = ref.current;
    if (!v) return;
    v.currentTime = t;
    void v.play().catch(() => {});
  };
  return (
    <Panel title={<span className="flex items-center gap-2"><Clapperboard size={16} className="text-hud" /> Le daily en vidéo <span className="label">{mmss(p.duration)}</span></span>}>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
        <video ref={ref} className="aspect-video w-full rounded-lg border border-line bg-black" controls playsInline preload="metadata"
          src={`/api/podcast/video?v=${encodeURIComponent(p.updatedAt)}`} onTimeUpdate={(e) => setNow(e.currentTarget.currentTime)}>
          Ton navigateur ne lit pas cette vidéo.
        </video>
        {p.chapters.length > 0 && (
          <ol className="flex max-h-[360px] flex-col gap-1 overflow-y-auto">
            {p.chapters.map((c, i) => (
              <li key={i}>
                <button type="button" onClick={() => jump(c.t)}
                  className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition hover:bg-panel-2 ${i === current ? 'bg-hud/10 ring-1 ring-hud/40' : ''}`}>
                  <Avatar agent={team?.find((a) => a.id === c.agent)} name={c.name} size={28} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2"><span className="truncate text-sm font-semibold text-text">{c.name}</span><span className="label ml-auto">{mmss(c.t)}</span></span>
                    {c.text && <span className="line-clamp-1 text-xs text-muted">{c.text}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ol>
        )}
      </div>
      <Feedback p={p} now={now} jump={jump} />
    </Panel>
  );
}

/** Les retours sur la vidéo : pour que la suivante soit meilleure (ton, longueur, voix, ordre, animation…). */
function Feedback({ p, now, jump }: { p: Podcast; now: number; jump: (t: number) => void }) {
  const [text, setText] = useState('');
  const [atTime, setAtTime] = useState(true);
  const list = usePodcastFeedback().data ?? [];
  const add = useAddPodcastFeedback();
  const del = useDeletePodcastFeedback();
  const submit = () => {
    if (text.trim().length < 2) return;
    add.mutate({ text: text.trim(), t: atTime && now > 0 ? Math.round(now) : null }, { onSuccess: () => setText('') });
  };
  return (
    <div className="mt-4 flex flex-col gap-3 border-t border-line pt-4">
      <span className="label flex items-center gap-1.5"><MessageSquarePlus size={13} /> Tes retours pour les prochains podcasts</span>
      <textarea className="min-h-[70px] w-full resize-y rounded-md border border-line bg-panel-2 px-2.5 py-2 text-sm leading-relaxed text-text outline-none focus:border-hud/60" value={text} onChange={(e) => setText(e.target.value)} maxLength={2000}
        placeholder="Ex. : plus court, Tony parle trop vite, commence par la santé, change la voix de Matthew…"
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit(); }} />
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm text-muted">
          <input type="checkbox" checked={atTime} onChange={(e) => setAtTime(e.target.checked)} />
          au moment {mmss(now)} de la vidéo
        </label>
        <button type="button" className="btn btn-primary ml-auto" disabled={add.isPending || text.trim().length < 2} onClick={submit}>Envoyer au Journaliste</button>
      </div>
      {list.length > 0 && (
        <ul className="flex flex-col gap-2">
          {list.map((f) => (
            <li key={f.id} className="flex items-start gap-2 rounded-lg border border-line bg-panel-2/60 p-2.5 text-sm">
              {f.t != null && (f.podcastDate === p.date
                ? <button type="button" className="chip shrink-0 border-hud/40 text-hud" onClick={() => jump(f.t!)} title="Aller à ce moment">{mmss(f.t)}</button>
                : <span className="chip shrink-0 border-line text-muted">{mmss(f.t)}</span>)}
              <span className="min-w-0 flex-1 whitespace-pre-wrap text-text/90">{f.text}
                <span className="mt-1 block text-xs text-muted">
                  {f.podcastDate ? `sur le daily du ${dayLabel(f.podcastDate)}` : 'noté'}
                  {f.appliedIn && <span className="ml-2 inline-flex items-center gap-1 text-emerald-400"><Check size={11} /> pris en compte le {dayLabel(f.appliedIn)}</span>}
                </span>
              </span>
              <button type="button" className="shrink-0 rounded p-1 text-muted hover:text-red-400" title="Retirer ce retour (le Journaliste n’en tiendra plus compte)"
                onClick={() => del.mutate(f.id)}><Trash2 size={14} /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Le podcast du daily en vidéo : les chefs donnent leur récap à tour de rôle. Un chapitre par prise de parole (sa tête,
// son nom) : un clic y saute, celui qui parle est surligné. Seule la dernière vidéo existe (le Journaliste la remplace).
import { useRef, useState } from 'react';
import { Clapperboard } from 'lucide-react';
import { Panel } from 'vibe-design';
import type { Podcast } from '@shared/types';
import { useTeam } from '@/lib/queries';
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
    </Panel>
  );
}

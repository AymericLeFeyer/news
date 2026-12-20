// Accueil : l'édition du jour en grand, puis le dossier du jour ; navigation d'une édition à l'autre (?jour=AAAA-MM-JJ).
import { useEffect } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { ChevronLeft, ChevronRight, Newspaper } from 'lucide-react';
import { Empty, Notice, PageHeader, dayLabel, longDate } from 'vibe-design';
import { WEEKDAY_LABEL, today, weekdayOf } from '@shared/types';
import { useDay, usePodcast, useSettings } from '@/lib/queries';
import { PodcastPlayer } from '@/components/PodcastPlayer';
import { EditionView, themeInfo } from '@/components/EditionView';

export function Aujourdhui() {
  const [params] = useSearchParams();
  const asked = params.get('jour');
  const jour = asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : null;
  const { data: day, error } = useDay(jour);
  const { data: settings } = useSettings();
  const { data: podcast } = usePodcast();
  const { hash } = useLocation();

  // arrivée depuis les archives sur un dossier précis (#id)
  useEffect(() => {
    if (day && hash) document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [day, hash]);

  if (error) return <Notice tone="warn">{error.message}</Notice>;
  if (!day) return <Empty>Chargement…</Empty>;

  const t = today();
  const planned = settings?.schedule[weekdayOf(t)];
  const next = `La prochaine édition paraît vers ${settings?.hour ?? '07:00'}${planned ? `, avec le dossier « ${themeInfo(planned, settings).label} »` : ''}.`;

  if (!day.date) {
    return (
      <div className="flex flex-col gap-5">
        <PageHeader kicker="La gazette du QG" title="Aujourd’hui" />
        <Empty>
          <span className="flex flex-col items-center gap-2">
            <Newspaper size={28} className="text-hud" />
            <span>Le Journaliste n’a encore rien publié. {next}</span>
          </span>
        </Empty>
      </div>
    );
  }

  const latest = !jour;
  const title = (
    <div className="-ml-2 flex min-w-0 items-center gap-1">
      <Step to={day.prev} label="Édition précédente"><ChevronLeft size={20} /></Step>
      <h1 className="truncate text-2xl font-semibold text-text first-letter:uppercase md:text-3xl">
        <span className="sm:hidden">{dayLabel(day.date)}</span><span className="hidden sm:inline">{longDate(day.date)}</span>
      </h1>
      <Step to={day.next} label="Édition suivante"><ChevronRight size={20} /></Step>
    </div>
  );
  const kicker = day.date === t ? 'L’édition du jour' : `Édition du ${WEEKDAY_LABEL[weekdayOf(day.date)].toLowerCase()}`;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader kicker={kicker} title={title}
        right={!latest && <Link to="/" className="btn">Dernière édition</Link>} />

      {latest && day.date < t && <Notice>Pas encore d’édition aujourd’hui. {next}</Notice>}

      {/* le podcast n'existe que pour la dernière édition qui en a eu un : affiché sur la page de son jour */}
      {podcast && podcast.date === day.date && <PodcastPlayer p={podcast} />}

      {day.daily
        ? <EditionView e={day.daily} settings={settings} />
        : <Empty>Pas d’édition quotidienne ce jour-là.</Empty>}

      {day.themes.map((e) => (
        <section key={e.id} className="flex flex-col gap-3">
          <div className="flex items-center gap-3 pt-4">
            <span className="label !text-hud/80">Le dossier du jour</span>
            <span className="h-px flex-1 bg-line" />
          </div>
          <EditionView e={e} settings={settings} />
        </section>
      ))}
    </div>
  );
}

/** Chevron vers l'édition voisine (désactivé s'il n'y en a pas). */
function Step({ to, label, children }: { to: string | null; label: string; children: React.ReactNode }) {
  const cls = 'grid h-8 w-8 shrink-0 place-items-center rounded-md text-muted transition hover:bg-panel-2 hover:text-hud';
  if (!to) return <span aria-hidden className={`${cls} pointer-events-none opacity-25`}>{children}</span>;
  return <Link to={`/?jour=${to}`} aria-label={label} title={`${label} (${dayLabel(to)})`} className={cls}>{children}</Link>;
}

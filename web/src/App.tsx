// Le cadre de Vibe Design et les pages.
import { useEffect } from 'react';
import { Route, Routes, useLocation } from 'react-router';
import { Archive, Newspaper, MonitorPlay, Settings as SettingsIcon } from 'lucide-react';
import { AppShell, SidebarSection, StatusRow, dayLabel, type NavItem } from 'vibe-design';
import { today, weekdayOf } from '@shared/types';
import { useDay, useSettings } from '@/lib/queries';
import { themeInfo } from '@/components/EditionView';
import { Aujourdhui } from '@/pages/Aujourdhui';
import { Archives } from '@/pages/Archives';
import { Reglages } from '@/pages/Reglages';
import { Videos } from '@/pages/Videos';

const nav: NavItem[] = [
  { to: '/', label: 'Aujourd’hui', icon: Newspaper, end: true },
  { to: '/archives', label: 'Archives', icon: Archive },
  { to: '/videos', label: 'Vidéos', icon: MonitorPlay },
  { to: '/reglages', label: 'Réglages', icon: SettingsIcon, bottom: true },
];

export function App() {
  const { pathname, search, hash } = useLocation();
  // en haut de page à chaque changement d'écran, sauf arrivée sur une ancre (#dossier)
  useEffect(() => { if (!hash) window.scrollTo(0, 0); }, [pathname, search, hash]);
  const { data: latest } = useDay(null);
  const { data: settings } = useSettings();
  const t = today();
  const planned = settings?.schedule[weekdayOf(t)];
  const status = (
    <SidebarSection title="État">
      <StatusRow label="Dernière édition" value={!latest ? '…' : latest.date ? dayLabel(latest.date) : 'aucune'}
        tone={!latest?.date ? 'off' : latest.date === t ? 'good' : 'warn'} />
      <StatusRow label="Parution" value={settings?.hour ?? '…'} tone="info" />
      <StatusRow label="Dossier du jour" value={!settings ? '…' : planned ? themeInfo(planned, settings).label : 'rien'} tone={planned ? 'info' : 'off'}
        title={planned ? themeInfo(planned, settings).label : undefined} />
    </SidebarSection>
  );
  return (
    <AppShell brand={{ name: 'News', tagline: 'la gazette du QG', icon: '/icon.svg' }} nav={nav} sidebar={status}>
      <Routes>
        <Route path="/" element={<Aujourdhui />} />
        <Route path="/archives" element={<Archives />} />
        <Route path="/videos" element={<Videos />} />
        <Route path="/reglages" element={<Reglages />} />
        <Route path="*" element={<Aujourdhui />} />
      </Routes>
    </AppShell>
  );
}

import { Compass, LayoutDashboard, Moon, Search, Send, SlidersHorizontal, SquareKanban, Sun, UserRound } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { CommandPalette, type Command } from './components/CommandPalette';
import { ToastProvider } from './components/ui';
import { useLoad } from './lib/api';
import { go, href, useRoute, type View } from './lib/route';
import type { Dashboard as DashboardData, Meta } from './lib/types';
import { Dashboard } from './views/Dashboard';
import { Me } from './views/Me';
import { AddOpportunity, Opportunities } from './views/Opportunities';
import { Outreach } from './views/Outreach';
import { Pipeline } from './views/Pipeline';
import { Searches } from './views/Searches';

const NAV: { view: View; label: string; short?: string; icon: typeof Send }[] = [
  { view: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { view: 'opportunities', label: 'Opportunities', short: 'Jobs', icon: Compass },
  { view: 'pipeline', label: 'Pipeline', icon: SquareKanban },
  { view: 'searches', label: 'Searches', icon: SlidersHorizontal },
  { view: 'outreach', label: 'Outreach', icon: Send },
  { view: 'me', label: 'Profile', icon: UserRound },
];

function useTheme() {
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === 'dark');
  const toggle = () => {
    const next = dark ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem('theme', next);
    } catch {
      // Private browsing: the choice lasts until the page closes.
    }
    setDark(!dark);
  };
  return { dark, toggle };
}

function Shell() {
  const { view, id, skill } = useRoute();
  const { dark, toggle } = useTheme();
  const { data: meta } = useLoad<Meta>('/meta');
  const { data: dash } = useLoad<DashboardData>('/dashboard');
  const [palette, setPalette] = useState(false);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (!document.querySelector('dialog[open]')) setPalette(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    document.title = `${NAV.find((n) => n.view === view)!.label} · CareerOps`;
    window.scrollTo(0, 0);
  }, [view]);

  const commands = useMemo<Command[]>(
    () => [
      { label: 'Add an opportunity', hint: 'Action', run: () => setAdding(true) },
      ...NAV.map((n) => ({ label: n.label, hint: 'Page', run: () => go(n.view) })),
    ],
    [],
  );
  const badge = dash?.attention.length ?? 0;

  return (
    <div className="app">
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>Skip to content</a>
      <aside className="side">
        <a className="brand" href={href('dashboard')}>
          <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
            <path d="M3 4h5c7 0 6 7 13 7h4v6h-4c-7 0-6 7-13 7H3z" fill="currentColor" opacity=".35" />
            <path d="M3 4h5c7 0 6 7 13 7h4v3H3z" fill="currentColor" />
          </svg>
          CareerOps
        </a>
        <button className="find" onClick={() => setPalette(true)}><Search size={16} aria-hidden="true" /><span>Search</span><kbd>Ctrl K</kbd></button>
        <nav aria-label="Main">
          {NAV.map(({ view: v, label, short, icon: Icon }) => (
            <a key={v} href={href(v)} aria-current={v === view ? 'page' : undefined}>
              <Icon size={19} aria-hidden="true" />
              <span className={short && 'full'}>{label}</span>
              {short && <span className="short">{short}</span>}
              {v === 'dashboard' && badge > 0 && <em aria-label={`${badge} need you`}>{badge}</em>}
            </a>
          ))}
        </nav>
        <div className="side-foot">
          {meta?.mode === 'demo' && <p>Demo data. Everything here is invented and resets when the server restarts.</p>}
          {meta?.mode === 'local' && <p>Saved on this computer.</p>}
          <button className="theme" onClick={toggle}>{dark ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}<span>{dark ? 'Light theme' : 'Dark theme'}</span></button>
        </div>
      </aside>
      <header className="topbar">
        <b>CareerOps</b>
        <button className="icon" aria-label="Search" onClick={() => setPalette(true)}><Search size={19} aria-hidden="true" /></button>
        <button className="icon" aria-label={dark ? 'Light theme' : 'Dark theme'} onClick={toggle}>{dark ? <Sun size={19} aria-hidden="true" /> : <Moon size={19} aria-hidden="true" />}</button>
      </header>
      <main id="main" tabIndex={-1} className={`view-${view}`}>
        {view === 'dashboard' && <Dashboard />}
        {view === 'opportunities' && <Opportunities id={id} skill={skill} />}
        {view === 'pipeline' && <Pipeline id={id} />}
        {view === 'searches' && <Searches id={id} />}
        {view === 'outreach' && <Outreach />}
        {view === 'me' && <Me />}
      </main>
      {palette && <CommandPalette base={commands} onClose={() => setPalette(false)} />}
      {adding && <AddOpportunity onClose={() => setAdding(false)} />}
    </div>
  );
}

export function App() {
  return <ToastProvider><Shell /></ToastProvider>;
}

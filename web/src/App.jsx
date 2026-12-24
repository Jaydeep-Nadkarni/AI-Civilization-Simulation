import { Component, lazy, Suspense, useEffect } from 'react';
import { MotionConfig } from 'framer-motion';
import { session } from './lib/session.js';
import { useRun } from './lib/hooks.js';
import { href, useRoute } from './lib/route.js';
import { Button, cx, Problem } from './components/ui.jsx';
import ControlBar from './components/ControlBar.jsx';
import Toasts from './components/Toasts.jsx';
import Runs from './pages/Runs.jsx';

const pages = { world: lazy(() => import('./pages/World.jsx')), overview: lazy(() => import('./pages/Overview.jsx')), dashboards: lazy(() => import('./pages/Dashboards.jsx')), town: lazy(() => import('./pages/Town.jsx')), government: lazy(() => import('./pages/Government.jsx')), decisions: lazy(() => import('./pages/Decisions.jsx')), events: lazy(() => import('./pages/Events.jsx')), parameters: lazy(() => import('./pages/Parameters.jsx')), report: lazy(() => import('./pages/Report.jsx')) };
const outside = { runs: Runs, new: lazy(() => import('./pages/Setup.jsx')), experiments: lazy(() => import('./pages/Experiments.jsx')) };
const NAV = [['world', 'World'], ['overview', 'Overview'], ['dashboards', 'Dashboards'], ['town', 'Towns'], ['government', 'Government'], ['decisions', 'Decisions'], ['events', 'Events'], ['parameters', 'Parameters'], ['report', 'Report']];
class Guard extends Component { state = { error: null }; static getDerivedStateFromError(error) { return { error }; } componentDidUpdate(p) { if (p.page !== this.props.page && this.state.error) this.setState({ error: null }); } render() { return this.state.error ? <div className="m-4 space-y-3"><Problem>This view hit an error: {this.state.error.message}</Problem><Button onClick={() => this.setState({ error: null })}>Try again</Button></div> : this.props.children; } }
const Loading = () => <p className="grid h-full place-items-center text-mute">Loading</p>;

export default function App() {
  const r = useRoute(); useRun(); const section = ['town', 'government'].includes(r.page) ? r.tab : r.sub;
  useEffect(() => { document.querySelector('[data-scroller]')?.scrollTo(0, 0); }, [r.page, section]);
  useEffect(() => { if (r.run) session.open(r.run); else session.close(); if (!r.run) session.id = null; }, [r.run]);
  const Page = r.run ? pages[r.page] ?? pages.world : outside[r.page] ?? Runs; const links = r.run ? NAV.map(([k, l]) => [k, l, href('run', r.run, k)]) : [['runs', 'Runs', href('runs')], ['new', 'New run', href('new')], ['experiments', 'Experiments', href('experiments')]];
  return <MotionConfig reducedMotion="user"><div className="flex h-full flex-col"><header className="flex h-11 shrink-0 items-center gap-4 border-b border-line bg-panel px-3"><a href={href('runs')} className="flex items-center gap-2 font-semibold whitespace-nowrap"><img src="/icon.svg" alt="" width="20" height="20" />Four Towns</a><nav aria-label="Main" className="flex min-w-0 flex-1 gap-0.5 overflow-x-auto">{links.map(([k, l, h]) => <a key={k} href={h} aria-current={r.page === k ? 'page' : undefined} className={cx('rounded px-2.5 py-1 whitespace-nowrap', r.page === k ? 'bg-raised text-ink' : 'text-mute hover:text-ink')}>{l}</a>)}</nav>{r.run && session.run && <span className="max-w-64 truncate text-mute max-md:hidden" title={`Seed ${session.run.seed}`}>{session.run.name}</span>}</header>
    <main className="min-h-0 flex-1"><Guard page={`${r.page}/${r.sub}`}>{r.run && session.error ? <div className="m-4 space-y-3"><Problem>{session.error}</Problem><Button onClick={() => { const { id } = session; session.id = null; session.open(id); }}>Try again</Button></div> : r.run && !session.loaded ? <Loading /> : <Suspense fallback={<Loading />}><Page /></Suspense>}</Guard></main>{r.run && !session.error && <ControlBar />}<Toasts /></div></MotionConfig>;
}

import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { Box, Clock3, Columns2, Grid2x2, Grid3x3, Home, Map as MapIcon, Minus, Plus, RotateCcw, RotateCw, SlidersHorizontal, Square, SquareDashed, Sun } from 'lucide-react';
import { session } from '../lib/session.js';
import { ORDER, useRun, useShown, useStatus, useTopic } from '../lib/hooks.js';
import { prefs, setPrefs, usePrefs } from '../lib/prefs.js';
import { goAt, useRoute } from '../lib/route.js';
import { fmt, fmtParam } from '../lib/format.js';
import { TOWN_COLOR } from '../lib/palette.js';
import { cx, Dot, IconButton } from '../components/ui.jsx';
import { detect, lower, TIERS } from '../world/quality.js';
import { home, rotate, setView, zoomBy } from '../world/controls.js';
import { layout } from '../world/panes.js';
import { LayerPicker } from '../world/Legend.jsx';
import Minimap from '../world/Minimap.jsx';
import Inspector from '../world/Inspector.jsx';
import { clock } from '../world/clock.js';
import HistoryBar from '../world/HistoryBar.jsx';
import Scene2D from '../world/Scene2D.jsx';
import ComparePanel from '../world/ComparePanel.jsx';

const Scene3D = lazy(() => import('../world/Scene3D.jsx'));
function TownTab({ id, active, onClick }) { useShown(); return <button type="button" onClick={onClick} aria-pressed={active} className={cx('flex h-9 items-center gap-2 border-b-2 px-3', active ? 'border-ink bg-raised' : 'border-transparent text-soft hover:text-ink')}><Dot color={TOWN_COLOR[id]} /><span className="font-semibold">{session.names[id] ?? id}</span><span className="num text-mute" title="Composite score">{fmt(session.score(id), 'index')}</span></button>; }
/** Which town a pane shows, with the few numbers that matter when comparing. */
function PaneLabel({ view }) { const shown = useShown(); const d = view.day ?? shown; const v = (id) => session.val(view.town, id, d); return <div className="pointer-events-none absolute top-2 left-2 rounded border border-line bg-panel/90 px-2 py-1"><div className="flex items-center gap-1.5 font-semibold"><Dot color={TOWN_COLOR[view.town]} />{session.names[view.town]}<span className="font-normal text-mute">day {d}</span></div><div className="num text-xs text-soft">{fmtParam('econ.gdpReal', v('econ.gdpReal'))}, {fmt(v('pop.total'), 'people')} people, score {fmt(session.score(view.town, d), 'index')}</div></div>; }
function Settings({ p, tier, info }) {
  return <div data-ui className="absolute top-11 right-0 z-20 w-64 rounded-md border border-edge bg-panel p-3"><fieldset><legend className="mb-1 text-xs text-mute">Drawing quality</legend>{['auto', ...Object.keys(TIERS)].map((q) => <label key={q} className="flex items-center gap-2 py-0.5"><input type="radio" name="quality" checked={p.quality === q} onChange={() => setPrefs({ quality: q })} disabled={!info.webgl && !['auto', 'flat'].includes(q)} />{q === 'auto' ? `Automatic (${TIERS[tier].label.toLowerCase()})` : TIERS[q].label}</label>)}</fieldset><p className="mt-2 text-xs text-mute">{info.webgl ? 'Low suits a laptop on battery. The 2D map needs no graphics chip.' : 'This browser has no WebGL, so only the 2D map is available.'}</p>
    <label className="mt-2 flex items-center gap-2 border-t border-line pt-2"><input type="checkbox" checked={p.cycle} onChange={(e) => setPrefs({ cycle: e.target.checked })} />Day and night light</label><p className="mt-1 text-xs text-mute">The light cycle, traffic and weather run only while the simulation runs.</p></div>;
}
export default function World() {
  useRun(); useStatus(); useTopic('view'); const { sub } = useRoute(); const p = usePrefs(); const mode = sub === 'four' || sub === 'then' ? sub : 'one'; const [selected, setSelected] = useState(null); const [settings, setSettings] = useState(false); const info = useMemo(detect, []); const [auto, setAuto] = useState(info.tier); const tier = p.quality === 'auto' ? auto : !info.webgl ? 'flat' : p.quality; const flat = !!TIERS[tier].flat; const [box, setBox] = useState(null); const [size, setSize] = useState({ w: 800, h: 500 });
  const views = useMemo(() => (mode === 'four' ? ORDER.map((town) => ({ town })) : mode === 'then' ? [{ town: p.town, day: 1 }, { town: p.town }] : [{ town: p.town }]), [mode, p.town]);
  const options = useMemo(() => ({ layer: p.layer, districts: p.districts, grid: p.grid, ...(TIERS[tier].flat ? {} : { ambient: TIERS[tier].ambient / (views.length > 2 ? 2.5 : 1), trees: TIERS[tier].trees, shadows: TIERS[tier].shadows }) }), [p.layer, p.districts, p.grid, tier, views.length]);
  useEffect(() => { clock.cycle = p.cycle; session.bump('view'); }, [p.cycle]); useEffect(() => { setView(prefs().view); if (mode === 'then' && session.day >= 1) session.need(1); }, [mode]);
  useEffect(() => { if (!box) return undefined; const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height })); ro.observe(box); return () => ro.disconnect(); }, [box]);
  const slow = useCallback(() => setAuto((t) => lower(t)), []); const look = (v) => { setPrefs({ view: v }); setView(v); }; const pickTown = (t) => { setPrefs({ town: t }); setSelected(null); if (mode === 'four') goAt('world'); }; const setMode = (m) => { setSelected(null); goAt('world', m === 'one' ? null : m); };
  const ready = ORDER.every((t) => session.maps[t]) && session.day >= 0; const loading = ready && !session.frames.has(session.shown);
  return <div className="flex h-full flex-col"><div className="flex flex-wrap items-center border-b border-line bg-panel pr-2">{ORDER.map((t) => <TownTab key={t} id={t} active={mode !== 'four' && p.town === t} onClick={() => pickTown(t)} />)}<div className="ml-auto flex items-center gap-1 py-0.5">
    <IconButton icon={Square} label="One town" active={mode === 'one'} onClick={() => setMode('one')} /><IconButton icon={Grid2x2} label="All four towns side by side" active={mode === 'four'} onClick={() => setMode('four')} /><IconButton icon={Columns2} label="Day 1 beside the day shown" active={mode === 'then'} disabled={session.day < 1} onClick={() => setMode('then')} /><span className="mx-1 h-5 w-px bg-line" />
    <IconButton icon={Box} label="Angled view" active={!flat && p.view === 'iso'} disabled={flat} onClick={() => look('iso')} /><IconButton icon={MapIcon} label="View from above" active={flat || p.view === 'top'} disabled={flat} onClick={() => look('top')} /><span className="mx-1 h-5 w-px bg-line" /><IconButton icon={SquareDashed} label="District boundaries" active={p.districts} onClick={() => setPrefs({ districts: !p.districts })} /><IconButton icon={Grid3x3} label="Land parcels" active={p.grid} onClick={() => setPrefs({ grid: !p.grid })} />
    <div className="relative"><IconButton icon={SlidersHorizontal} label="Drawing settings" active={settings} aria-expanded={settings} onClick={() => setSettings(!settings)} />{settings && <Settings p={p} tier={tier} info={info} />}</div></div></div>
    <div className="flex min-h-0 flex-1"><div ref={setBox} className="relative min-w-0 flex-1 overflow-hidden bg-page">{!ready ? <p className="grid h-full place-items-center text-mute">The towns are writing their founding documents. The map appears when all four are done.</p> : <>
      {flat ? <Scene2D views={views} options={options} selected={selected} onSelect={setSelected} /> : <Suspense fallback={<p className="grid h-full place-items-center text-mute">Loading the map</p>}><Scene3D key={tier} views={views} options={options} tier={TIERS[tier]} selected={selected} onSelect={setSelected} onSlow={slow} /></Suspense>}
      {views.length > 1 && layout(views.length, size.w, size.h).map((q, i) => <div key={i} className="pointer-events-none absolute" style={{ left: q.x, top: q.y, width: q.w, height: q.h }}><PaneLabel view={views[i]} /></div>)}
      {views.length === 1 ? <div className="absolute top-3 left-3"><LayerPicker layer={p.layer} flat={flat} /></div> : <div className="absolute bottom-3 left-3"><LayerPicker layer={p.layer} flat={flat} /></div>}
      <div className="absolute right-3 bottom-3 flex items-end gap-2"><div data-ui className="flex flex-col rounded-md border border-line bg-panel/95"><IconButton icon={Plus} label="Zoom in" onClick={() => zoomBy(1.3)} /><IconButton icon={Minus} label="Zoom out" onClick={() => zoomBy(1 / 1.3)} />{!flat && <><IconButton icon={RotateCcw} label="Turn left" onClick={() => rotate(-Math.PI / 4)} /><IconButton icon={RotateCw} label="Turn right" onClick={() => rotate(Math.PI / 4)} /></>}<IconButton icon={Home} label="Back to the town centre" onClick={home} /></div>{views.length === 1 && <Minimap town={p.town} options={options} />}</div>
      {loading && <p role="status" className="absolute top-3 left-1/2 -translate-x-1/2 rounded border border-line bg-panel px-2 py-1 text-xs"><Clock3 size={12} className="mr-1 inline" aria-hidden />Loading day {session.shown}</p>}{selected && <Inspector selected={selected} onClose={() => setSelected(null)} />}</>}</div>
      {mode !== 'one' && ready && <ComparePanel mode={mode} town={p.town} />}</div><HistoryBar /></div>;
}

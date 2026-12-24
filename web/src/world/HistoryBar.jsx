import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, Radio } from 'lucide-react';
import { session } from '../lib/session.js';
import { useShown, useStatus, useTopic } from '../lib/hooks.js';
import { dateText } from '../lib/format.js';
import { Button, cx, IconButton } from '../components/ui.jsx';
import { clock } from './clock.js';

const MARKS = [1, 30, 60, 90, 180, 270, 365]; const SPEEDS = [4, 10, 20];
/** Look at any recorded day, or play the recorded days as a time-lapse. */
export default function HistoryBar() {
  const shown = useShown(); useStatus(); useTopic('view'); const [playing, setPlaying] = useState(false); const [fps, setFps] = useState(10); const next = useRef(null); const last = Math.max(0, session.day); const past = session.viewDay !== null;
  const stop = useCallback(() => { clock.lapse = false; setPlaying(false); }, []); const jump = (d) => { stop(); session.look(d); };
  const start = () => { if (session.shown >= last) session.look(0); next.current = session.shown; clock.lapse = true; setPlaying(true); };
  useEffect(() => { if (!playing) return undefined; const id = setInterval(() => { const d = (next.current ?? session.shown) + 1; if (d > session.day) { session.look(null); stop(); return; } session.need(d, 50); if (!session.frames.has(d)) return; next.current = d; session.look(d); }, 1000 / fps); return () => clearInterval(id); }, [playing, fps, stop]);
  useEffect(() => () => { clock.lapse = false; }, []);
  return <div className="flex min-h-12 shrink-0 items-center gap-3 border-t border-line bg-panel px-3 max-md:flex-wrap max-md:gap-y-1.5 max-md:py-2"><IconButton icon={playing ? Pause : Play} label={playing ? 'Stop the time-lapse' : 'Play a time-lapse of the recorded days'} onClick={playing ? stop : start} disabled={last < 2} />
    <label className="flex items-center gap-1.5 text-xs text-mute">Days a second<select value={fps} onChange={(e) => setFps(Number(e.target.value))} className="h-7 rounded border border-line bg-raised px-1 text-ink">{SPEEDS.map((s) => <option key={s}>{s}</option>)}</select></label>
    <div className="relative min-w-40 flex-1"><input type="range" min={0} max={Math.max(1, last)} value={shown} onChange={(e) => jump(Number(e.target.value))} aria-label="Day shown on the map" aria-valuetext={`Day ${shown}`} className="block w-full" /></div>
    <div className="hidden gap-1 lg:flex">{MARKS.map((m) => <button key={m} type="button" disabled={m > last} onClick={() => jump(m)} className={cx('num h-7 rounded border px-1.5 text-xs', shown === m ? 'border-edge bg-raised text-ink' : 'border-line text-soft hover:text-ink')}>Day {m}</button>)}</div>
    <span className="num w-32 text-right whitespace-nowrap max-md:ml-auto">{past ? <>Day {shown}, {dateText(shown)}</> : <span className="text-mute">Latest day</span>}</span><Button small icon={Radio} active={!past} onClick={() => { stop(); session.look(null); }} disabled={!past}>Latest</Button></div>;
}

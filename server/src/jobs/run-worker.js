import { parentPort, workerData } from 'node:worker_threads';
import { gzipSync } from 'node:zlib';
import { Runner, QuotaPause } from '@fourtowns/agents';
import { nextMonthStart } from '@fourtowns/engine';
import { view } from '../views.js';

// Plays one run. The main thread sends commands; this thread owns the simulation and sends back
// days as they happen. State is attached to a batch at least once a second so progress is durable.
const DAYS_PER_SECOND = { 1: 0.5, 5: 2.5, 10: 5, 50: 25 };
const MAX_UNSAVED = 80;

const abort = new AbortController(); const waiters = new Set(); const wake = () => { for (const w of [...waiters]) w(); };
const nap = (ms) => new Promise((ok) => { const done = () => { clearTimeout(t); waiters.delete(done); ok(); }; const t = setTimeout(done, ms); waiters.add(done); });
let mode = 'paused'; let speed = workerData.speed ?? 1; let until = null; let looping = false; let sent = 0; let saved = 0; let lastState = 0; let lastPost = 0; let sinceState = 0; let nextKeep = 30; let dirty = false;

const empty = () => ({ foundings: [], maps: [], days: [], decisions: [], forecasts: [], calls: [] }); let out = empty();
const emit = (kind, x) => {
  const label = (id) => { const c = runner.controllers[id]; return { kind: c.kind, label: c.label, provider: c.profile?.provider ?? null, model: c.profile?.model ?? null }; };
  if (kind === 'founding') { const { calls, ...founding } = x; out.foundings.push({ town: x.town, name: runner.sim.towns[x.town].name, controller: label(x.town), founding }); out.calls.push(...calls.map((c) => ({ ...c, town: x.town, decision: null }))); }
  if (kind === 'map') out.maps.push({ town: x.town, map: x.map, base: runner.sim.base[x.town] });
  if (kind === 'day') out.days.push(x);
  if (kind === 'decision') { const { calls, ...d } = x; out.decisions.push(d); out.calls.push(...calls.map((c) => ({ ...c, town: x.town, decision: x.id }))); }
  if (kind === 'forecast') out.forecasts.push(x);
};
const opts = { controllers: workerData.controllers, options: workerData.options, env: workerData.env, emit };
const runner = workerData.state ? Runner.restore({ state: workerData.state, ...opts }) : new Runner({ config: workerData.config, ...opts });

function post(force = false) {
  const now = Date.now(); if (!out.days.length && !out.foundings.length && !(force && dirty)) return; if (!force && now - lastPost < 90) return;
  const paid = out.calls.some((c) => c.provider !== 'Mock'); const need = force || paid || now - lastState > 1000 || sinceState >= 25 || runner.sim.done; const batch = { ...out, day: runner.sim.day, state: null, keep: false };
  if (need) { batch.state = gzipSync(JSON.stringify(runner.checkpoint()), { level: 1 }); batch.keep = runner.sim.day >= nextKeep; if (batch.keep) nextKeep = Math.floor(runner.sim.day / 30) * 30 + 30; lastState = now; sinceState = 0; }
  dirty = !need;
  out = empty(); lastPost = now; sent = runner.sim.day; parentPort.postMessage({ t: 'batch', batch });
}
const status = (s, reason = null) => parentPort.postMessage({ t: 'status', status: s, reason, day: runner.sim.day, speed });

async function guard(fn) {
  try { await fn(); return true; } catch (e) {
    mode = 'paused'; if (abort.signal.aborted) return false; post(true);
    if (e instanceof QuotaPause) status('paused', { kind: 'quota', town: e.town, retryAfterMs: e.retryAfterMs ?? null, message: e.message }); else { status('failed', { kind: e.name, message: String(e.message).slice(0, 600) }); console.error(e); }
    return false;
  }
}
async function loop() {
  if (looping) return; looping = true;
  try {
    if (!runner.founded) { status('founding'); if (!(await guard(() => runner.found(abort.signal)))) return; post(true); }
    if (mode === 'running') status('running');
    while (mode !== 'paused' && !runner.sim.done && !abort.signal.aborted) {
      const t0 = Date.now(); const asking = runner.due() && Object.values(runner.controllers).some((c) => c.kind === 'model'); if (asking) { post(true); parentPort.postMessage({ t: 'thinking', day: runner.sim.day + 1, on: true }); } // A model can take minutes, so the days so far are shown first.
      const ok = await guard(() => runner.step(abort.signal)); if (asking) parentPort.postMessage({ t: 'thinking', on: false }); if (!ok) return; sinceState += 1;
      if (mode === 'step' || (until && runner.sim.day >= until)) mode = 'paused';
      post(mode === 'paused' || asking);
      while (sent - saved > MAX_UNSAVED && !abort.signal.aborted) await nap(500);
      const rate = until ? Infinity : DAYS_PER_SECOND[speed]; const wait = 1000 / rate - (Date.now() - t0); if (mode === 'running' && wait > 1) await nap(wait); else await new Promise(setImmediate);
      if (mode === 'pausing') mode = 'paused';
    }
    post(true); until = null; status(runner.sim.done ? 'finished' : 'paused');
  } finally { looping = false; if (mode === 'running' && !runner.sim.done && !abort.signal.aborted) loop(); }
}

const COMMANDS = {
  play: () => { until = null; mode = 'running'; if (looping) status('running'); loop(); },
  pause: () => { until = null; if (looping && mode !== 'paused') { mode = 'pausing'; wake(); } else status('paused'); },
  step: () => { if (!looping) { mode = 'step'; loop(); } },
  month: () => { until = Math.min(runner.sim.config.days, nextMonthStart(Math.max(1, runner.sim.day))); mode = 'running'; wake(); loop(); },
  finish: () => { until = runner.sim.config.days; mode = 'running'; wake(); loop(); },
  speed: (m) => { if (DAYS_PER_SECOND[m.speed]) speed = m.speed; until = null; wake(); status(looping ? 'running' : 'paused'); },
  found: () => { mode = 'paused'; loop(); },
};
parentPort.on('message', (m) => {
  if (m.t === 'cmd') COMMANDS[m.action]?.(m);
  else if (m.t === 'saved') { saved = m.day; wake(); }
  else if (m.t === 'view') { try { parentPort.postMessage({ t: 'answer', id: m.id, value: view(runner.sim, m.name, m.args) }); } catch (e) { parentPort.postMessage({ t: 'answer', id: m.id, error: e.message, status: e.status ?? 500 }); } }
  else if (m.t === 'close') { abort.abort(); mode = 'paused'; wake(); const end = () => { if (looping) return setTimeout(end, 20); post(true); parentPort.postMessage({ t: 'closed' }); parentPort.close(); }; end(); }
});
saved = runner.sim.day; nextKeep = Math.floor(runner.sim.day / 30) * 30 + 30; parentPort.postMessage({ t: 'ready', day: runner.sim.day, founded: runner.founded, done: runner.sim.done });

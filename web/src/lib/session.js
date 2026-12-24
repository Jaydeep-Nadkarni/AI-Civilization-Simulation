import { PARAMS, PARAM_INDEX } from '@fourtowns/engine';
import { api } from './api.js';

// The open run. Its history lives here as typed arrays, outside React, so a fast run does not cause
// a render per day: the 3D view reads it every frame, and components listen to throttled topics.
export const ORDER = ['alpha', 'beta', 'gamma', 'delta']; const W = PARAMS.length + 1; const FRAMES_KEPT = 140;
const TOPICS = { status: 0, day: 250, slow: 1000, decisions: 400, log: 600, run: 0, view: 0, notice: 0 };

class Session {
  constructor() { this.v = Object.fromEntries(Object.keys(TOPICS).map((k) => [k, 0])); this.subs = Object.fromEntries(Object.keys(TOPICS).map((k) => [k, new Set()])); this.timers = {}; this.clear(); }
  clear() { Object.assign(this, { id: null, run: null, status: { status: 'loading', day: 0, speed: 5, thinking: null, reason: null }, data: Object.fromEntries(ORDER.map((t) => [t, []])), day: -1, viewDay: null, frames: new Map(), asked: new Set(), roads: {}, maps: {}, names: {}, controllers: {}, decisions: [], log: [], notices: [], penalties: {}, crises: {}, loaded: false, error: null, analysis: null }); }

  // ----- Subscriptions
  bump(topic) { const wait = TOPICS[topic]; const fire = () => { this.timers[topic] = null; this.v[topic] += 1; for (const f of this.subs[topic]) f(); }; if (!wait) return fire(); this.timers[topic] ??= setTimeout(fire, wait); }
  listen(topic, f) { this.subs[topic].add(f); return () => this.subs[topic].delete(f); }

  // ----- Loading
  async open(id) {
    if (this.id === id && !this.error) return; this.close(); this.clear(); this.id = id; this.ctl = new AbortController(); const { signal } = this.ctl; this.bump('run'); const early = []; this.early = early;
    try {
      const run = await api(`/runs/${id}`, { signal }); if (this.id !== id) return; this.#adopt(run); this.#stream(id);
      if (run.day >= 0 && run.towns.length) { const [, roads, decisions, log] = await Promise.all([this.#pull(0), api(`/runs/${id}/roads`, { signal }), api(`/runs/${id}/decisions`, { signal }), api(`/runs/${id}/log?limit=20000`, { signal })]); if (this.id !== id) return; this.roads = roads; this.decisions = decisions; this.log = log; if (this.day >= 0) await this.need(this.day); this.#past(); }
      this.loaded = true; this.early = null; for (const [k, d] of early) this.#event(k, d); for (const k of Object.keys(TOPICS)) this.bump(k);
    } catch (e) { if (e.name === 'AbortError' || this.id !== id) return; this.error = e.message; this.bump('run'); }
  }
  /** What the bell would have collected, had this page been open all along. Already seen, so nothing pops up. */
  #past() {
    const old = (n) => ({ text: '', seen: true, ...n }); const list = [];
    for (const l of this.log) if (l.category === 'crisis' && l.tone < 0) list.push(old({ title: `${this.names[l.town]}: ${l.text}`, tone: 'warn', day: l.day }));
    for (const d of this.decisions) if (d.status === 'fallback') list.push(old({ title: `${this.names[d.town]}: no usable decision`, text: `${d.message ?? d.error}. Existing policy stays in force.`, tone: 'warn', day: d.day }));
    if (this.status.status === 'finished') list.push(old({ title: 'The run is complete', tone: 'good', day: this.day }));
    this.notices = [...this.notices, ...list.sort((a, b) => b.day - a.day).map((n, i) => ({ id: `past-${i}`, ...n }))].slice(0, 60);
  }
  close() { this.ctl?.abort(); this.source?.close(); this.source = null; }
  #adopt(run) { this.run = run; for (const t of run.towns) { this.names[t.town] = t.name; this.controllers[t.town] = t.controller; if (t.map) this.maps[t.town] = t.map; } this.status = { status: run.status, day: run.day, speed: run.speed, thinking: run.thinking, reason: run.reason }; this.analysis = run.analysis; this.bump('run'); this.bump('status'); }
  async refresh() { const id = this.id; const run = await api(`/runs/${id}`); if (this.id === id) this.#adopt(run); return run; }
  /** Fetch daily values from a day onwards. */
  async #pull(from) {
    const id = this.id; const r = await api(`/runs/${id}/series.bin?from=${from}`, { raw: true, signal: this.ctl.signal }); const towns = (r.headers.get('x-towns') ?? '').split(',').filter(Boolean); const days = Number(r.headers.get('x-days')); const f = new Float32Array(await r.arrayBuffer()); if (this.id !== id) return;
    towns.forEach((t, k) => { for (let d = 0; d < days; d++) this.data[t][from + d] = f.subarray((k * days + d) * W, (k * days + d + 1) * W); }); if (days) this.day = Math.max(this.day, from + days - 1); this.bump('day'); this.bump('slow');
  }
  #stream(id) {
    const s = new EventSource(`/api/runs/${id}/stream`); this.source = s;
    for (const k of ['status', 'days', 'decision', 'forecast', 'founding', 'finished', 'problem']) s.addEventListener(k, (e) => { if (this.id !== id) return; const d = JSON.parse(e.data); if (this.early) this.early.push([k, d]); else this.#event(k, d); });
    s.onerror = () => { this.offline = true; this.bump('status'); }; s.onopen = () => { if (this.offline) { this.offline = false; this.#catchUp(); } this.bump('status'); };
  }
  /** If the stream skipped days (a reconnect, or days saved while loading), read them from the server. */
  async #catchUp() { if (this.catching) return; this.catching = true; try { for (let i = 0; i < 6 && this.day < this.status.day; i++) { await this.#pull(this.day + 1); if (this.day < this.status.day) await new Promise((ok) => setTimeout(ok, 500)); } const [roads, decisions, log] = await Promise.all([api(`/runs/${this.id}/roads`), api(`/runs/${this.id}/decisions`), api(`/runs/${this.id}/log?limit=20000`)]); Object.assign(this, { roads, decisions, log }); this.frames.clear(); this.asked.clear(); await this.need(this.day); this.bump('decisions'); this.bump('log'); } catch { /* the stream will bring a later day and try again */ } finally { this.catching = false; } }
  #event(kind, d) {
    if (kind === 'status') { this.status = { ...this.status, ...d }; this.bump('status'); if (d.day > this.day + 1) setTimeout(() => { if (d.day > this.day) this.#catchUp(); }, 1500); if (['paused', 'finished'].includes(d.status) && this.run && !this.run.towns.length) this.refresh(); if (d.status === 'paused' && d.reason?.message) this.notify('Run paused', d.reason.message, 'warn'); if (d.status === 'failed') this.notify('Run stopped on an error', d.reason?.message ?? '', 'bad'); }
    else if (kind === 'founding') { for (const f of d) { this.names[f.town] = f.name; this.controllers[f.town] = f.controller; } this.refresh().then(async () => { if (this.day < 0) await this.#pull(0); if (!Object.keys(this.roads).length) this.roads = await api(`/runs/${this.id}/roads`); await this.need(Math.max(0, this.day)); this.bump('run'); }).catch(() => {}); }
    else if (kind === 'days') this.#days(d);
    else if (kind === 'decision') { if (!this.decisions.some((x) => x.id === d.id)) { this.decisions.push({ ...d, forecastResults: [], effect: null }); this.bump('decisions'); if (d.status === 'fallback') this.notify(`${this.names[d.town]}: no usable decision`, `${d.message ?? d.error}. Existing policy stays in force.`, 'warn', d.day); } }
    else if (kind === 'forecast') { const x = this.decisions.find((q) => q.id === d.decision); if (x) { x.forecastResults.push(d.result); this.bump('decisions'); } }
    else if (kind === 'finished') { this.notify('The run is complete', `${d.ranking[0].name} finishes first with ${d.ranking[0].score}.`, 'good'); this.refresh(); }
  }
  #days({ days, day, frames }) {
    for (const d of days) {
      if (d.day <= this.day) continue; if (d.day > this.day + 1) { this.#catchUp(); return; }
      for (const t in d.towns) { const x = d.towns[t]; const f = new Float32Array(W); f[0] = x.score; f.set(x.p, 1); this.data[t][d.day] = f; for (const [k, a] of x.roads) (this.roads[t] ??= []).push([k, a, d.day]); for (const l of x.log) { this.log.push({ town: t, ...l }); if (l.category === 'crisis' && l.tone < 0) this.notify(`${this.names[t]}: ${l.text}`, '', 'warn', l.day); } this.penalties[t] = x.penalties; this.crises[t] = x.crises; }
      this.day = d.day;
    }
    this.frames.set(day, frames); this.#trim(); this.status.day = day; this.bump('day'); this.bump('slow'); this.bump('log');
  }
  #trim() { for (const k of this.frames.keys()) { if (this.frames.size <= FRAMES_KEPT) break; this.frames.delete(k); this.asked.delete(k); } }
  notify(title, text = '', tone = 'info', day = this.day) { this.notices.unshift({ id: `${Date.now()}-${Math.random()}`, title, text, tone, day, seen: false }); this.notices.length = Math.min(60, this.notices.length); this.bump('notice'); }

  // ----- History
  /** Make sure the buildings of a day are here, and fetch `ahead` more for a time-lapse. */
  async need(day, ahead = 0) {
    const id = this.id; const want = []; for (let d = day; d <= Math.min(this.day, day + ahead); d++) if (!this.frames.has(d) && !this.asked.has(d)) want.push(d); if (!want.length) return; const from = want[0]; const to = Math.min(want[want.length - 1], from + 60); for (let d = from; d <= to; d++) this.asked.add(d);
    try { const r = await api(`/runs/${id}/frames?from=${from}&to=${to}`); if (this.id !== id) return; for (const d in r) { this.frames.set(Number(d), r[d]); } this.#trim(); this.bump('view'); } catch { for (let d = from; d <= to; d++) this.asked.delete(d); }
  }
  look(day) { this.viewDay = day === null || day >= this.day ? null : Math.max(0, day); if (this.viewDay !== null) this.need(this.viewDay); this.bump('view'); }
  get shown() { return this.viewDay ?? Math.max(0, this.day); }
  /** The frame for a day, or null while it is being fetched. Never a neighbour passed off as that day. */
  frame(town, day = null) { const d = day ?? this.shown; const f = this.frames.get(d); if (!f) { this.need(d); return null; } return f[town] ?? null; }

  val(town, id, day = this.shown) { const r = this.data[town]?.[day]; return r ? r[1 + PARAM_INDEX.get(id)] : NaN; }
  score(town, day = this.shown) { const r = this.data[town]?.[day]; return r ? r[0] : NaN; }
}
export const session = new Session();

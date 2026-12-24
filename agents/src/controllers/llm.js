import { parseDecision, extractJSON } from '../protocol/parse.js';
import { buildObservation, markSeen, newMemory, remember } from '../protocol/observe.js';
import { foundingPrompt, governingPrompt } from '../protocol/reference.js';
import { request } from '../providers/index.js';
import { sanitiseFounding, snapshot as takeSnapshot } from '@fourtowns/engine';

void takeSnapshot;
/**
 * A model governing a town. It holds only its own memory; the engine holds the state. A decision that
 * cannot be obtained becomes a recorded fallback: no actions, existing policy stays in force.
 */
export class ModelController {
  constructor({ town, profile, run, env = process.env }) { this.kind = profile.kind === 'mock' ? 'mock' : 'model'; this.town = town; this.profile = profile; this.run = run; this.env = env; this.memory = newMemory(); this.opening = null; this.system = null; this.awaiting = null; }
  get label() { return this.profile.label; }
  save() { return { memory: this.memory, opening: this.opening, awaiting: this.awaiting }; }
  load(s) { Object.assign(this, structuredClone(s)); this.system = null; }

  async #ask(system, user, purpose, check, signal) {
    const calls = []; let message = user; let failure = null;
    for (let i = 0; i <= this.profile.repairAttempts; i++) {
      const r = await request(this.profile, { system, user: message, purpose: i ? `${purpose}_repair` : purpose, env: this.env, signal }); calls.push(...r.calls);
      if (!r.ok) { failure = { error: r.error, message: r.message, retryAfterMs: r.retryAfterMs ?? null }; if (r.error !== 'truncated') break; message = `${user}\n\nYour previous reply was cut off. Reply again, shorter, with one complete JSON object.`; continue; }
      const parsed = check(r.text); if (parsed.ok) return { ok: true, value: parsed, calls, raw: r.text };
      Object.assign(calls.at(-1), { ok: false, error: 'invalid_output', message: parsed.error }); failure = { error: 'invalid_output', message: parsed.error };
      message = `${user}\n\nYour previous reply could not be used: ${parsed.error}. Reply again with one valid JSON object in the format described.`;
    }
    return { ok: false, ...failure, calls };
  }

  async found(snapshot, { signal } = {}) {
    const user = JSON.stringify({ task: 'found_government', town: snapshot.name, day: 0, population: snapshot.v.pop.total, treasury: snapshot.v.fin.treasury });
    const r = await this.#ask(foundingPrompt(), user, 'founding', (text) => { const j = extractJSON(text); if (!j.ok) return j; const s = sanitiseFounding(j.value, snapshot.name); return s.ok ? { ok: true, document: j.value } : { ok: false, error: s.notes.at(-1) }; }, signal);
    return r.ok ? { status: 'ok', document: r.value.document, rationale: String(r.value.document.rationale ?? '').slice(0, 900), calls: r.calls } : { status: 'fallback', document: null, error: r.error, message: r.message, retryAfterMs: r.retryAfterMs, calls: r.calls };
  }

  /** `previous` carries the engine's verdict on the last decision. */
  async decide(snapshot, { previous = null, signal } = {}) {
    // The opening position is the same for all towns and was fixed before anyone acted.
    this.opening ??= this.run.opening; this.system ??= governingPrompt({ ...this.run, opening: this.opening });
    if (previous && this.awaiting === previous.id) { remember(this.memory, previous, previous.results ?? [], previous.scoreThen); this.awaiting = null; }
    const observation = buildObservation(snapshot, this.memory, this.opening); const user = `OBSERVATION\n${JSON.stringify(observation)}`;
    const r = await this.#ask(this.system, user, 'decision', parseDecision, signal);
    const id = `${this.town}-${snapshot.day + 1}`; const head = { id, town: this.town, day: snapshot.day + 1, observed: snapshot.day, scoreThen: snapshot.score.total, calls: r.calls, observationTokens: Math.ceil(user.length / 3.6) };
    markSeen(snapshot, this.memory); this.awaiting = id;
    if (!r.ok) return { ...head, status: 'fallback', actions: [], analysis: '', goals: [], risk: null, forecast: [], error: r.error, message: r.message, retryAfterMs: r.retryAfterMs, fallback: 'No valid decision was received. Existing policies, budgets and projects continue.' };
    const d = r.value.decision; this.memory.notes = d.memory; this.memory.requests = d.requests;
    return { ...head, status: 'ok', actions: d.actions, analysis: d.analysis, goals: d.goals, risk: d.risk, forecast: d.forecast, requests: d.requests, memory: d.memory, notes: d.notes };
  }
}

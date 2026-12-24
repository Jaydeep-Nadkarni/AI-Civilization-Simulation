import { parseDecision, extractJSON } from '../protocol/parse.js';
import { buildObservation, fitObservation, markSeen, newMemory, remember } from '../protocol/observe.js';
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
    const calls = []; const cap = this.profile.maxOutputTokens; let failure = null;
    // A model with a small reply budget is told about it, or it spends the budget on layout and is cut off.
    const ask = cap <= 1500 ? `${user}\n\nYour reply is cut off at ${cap} tokens. Write compact JSON on one line, leave out optional fields, keep every text short, and stay under ${Math.round(cap * 0.4)} words.` : user; let message = ask;
    for (let i = 0; i <= this.profile.repairAttempts; i++) {
      const r = await request(this.profile, { system, user: message, purpose: i ? `${purpose}_repair` : purpose, env: this.env, signal }); calls.push(...r.calls);
      if (!r.ok) { failure = { error: r.error, message: r.message, retryAfterMs: r.retryAfterMs ?? null }; if (r.error === 'truncated') message = `${ask}\n\nYour previous reply was cut off. Reply again at half the length, with one complete JSON object.`; else if (r.error === 'invalid_output') message = `${ask}\n\nYour previous reply was not valid JSON. Reply again with one valid JSON object in the format described.`; else break; continue; }
      const parsed = check(r.text); if (parsed.ok) return { ok: true, value: parsed, calls, raw: r.text };
      Object.assign(calls.at(-1), { ok: false, error: 'invalid_output', message: parsed.error }); failure = { error: 'invalid_output', message: parsed.error };
      message = `${ask}\n\nYour previous reply could not be used: ${parsed.error}. Reply again with one valid JSON object in the format described.`;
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
    const { itpm, tpm } = this.profile.limits ?? {}; const cap = Math.min(itpm ? itpm * 0.87 : Infinity, tpm ? tpm * 0.83 : Infinity); // Some providers refuse one request larger than a minute's allowance.
    const observation = fitObservation(buildObservation(snapshot, this.memory, this.opening), (cap - this.system.length / 3.4) * 2.3); let user = `OBSERVATION\n${JSON.stringify(observation)}`;
    let r = await this.#ask(this.system, user, 'decision', parseDecision, signal);
    if (!r.ok && r.error === 'too_large') {
      const shorter = `OBSERVATION\n${JSON.stringify(fitObservation(observation, user.length * 0.7))}`;
      if (shorter.length < user.length * 0.97) { const first = r.calls; user = shorter; r = await this.#ask(this.system, user, 'decision', parseDecision, signal); r.calls = [...first, ...r.calls]; }
    }
    const id = `${this.town}-${snapshot.day + 1}`; const head = { id, town: this.town, day: snapshot.day + 1, observed: snapshot.day, scoreThen: snapshot.score.total, calls: r.calls, observationTokens: Math.ceil(user.length / 3.6) };
    markSeen(snapshot, this.memory); this.awaiting = id;
    if (!r.ok) return { ...head, status: 'fallback', actions: [], analysis: '', goals: [], risk: null, forecast: [], error: r.error, message: r.message, retryAfterMs: r.retryAfterMs, fallback: 'No valid decision was received. Existing policies, budgets and projects continue.' };
    const d = r.value.decision; this.memory.notes = d.memory; this.memory.requests = d.requests;
    return { ...head, status: 'ok', actions: d.actions, analysis: d.analysis, goals: d.goals, risk: d.risk, forecast: d.forecast, requests: d.requests, memory: d.memory, notes: d.notes };
  }
}

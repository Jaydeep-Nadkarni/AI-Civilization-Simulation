import { decideByRules, newRuleState } from '../rules/policy.js';
import { ruleFounding } from '../rules/founding.js';

/** The baseline. No model, no network, no randomness: the same snapshot always gives the same answer. */
export class RuleController {
  constructor({ town, rules = {} }) { this.kind = 'rules'; this.town = town; this.rules = rules; this.state = newRuleState(); }
  get label() { return 'Rule-based'; }
  save() { return { state: this.state }; }
  load(s) { this.state = structuredClone(s.state); }
  async found(snapshot) { const document = ruleFounding(snapshot.name); return { status: 'ok', document, rationale: document.rationale, calls: [] }; }
  async decide(snapshot) {
    const d = decideByRules(snapshot, this.state, this.rules);
    return { id: `${this.town}-${snapshot.day + 1}`, town: this.town, day: snapshot.day + 1, observed: snapshot.day, scoreThen: snapshot.score.total, status: 'ok', calls: [], ...d };
  }
}
/** Holds policy as founded. Used to measure what governing is worth. */
export class IdleController {
  constructor({ town }) { this.kind = 'idle'; this.town = town; }
  get label() { return 'No decisions'; }
  save() { return {}; }
  load() {}
  async found(snapshot) { return { status: 'ok', document: ruleFounding(snapshot.name), rationale: 'Same founding as the rule-based town.', calls: [] }; }
  async decide(snapshot) { return { id: `${this.town}-${snapshot.day + 1}`, town: this.town, day: snapshot.day + 1, observed: snapshot.day, scoreThen: snapshot.score.total, status: 'ok', calls: [], actions: [], analysis: '', goals: [], risk: null, forecast: [] }; }
}

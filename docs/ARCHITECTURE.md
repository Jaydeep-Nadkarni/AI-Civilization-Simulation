# Four Towns: architecture

Four civilizations start identical, face the same shared shocks, and are governed for 365 days by
three AI models and one deterministic rule-based controller. The question the system exists to
answer is *which decision-making approach produces the strongest, most resilient and most
sustainable town*, so the design puts experimental validity ahead of everything else.

## Packages

```
engine/   Pure ESM, zero dependencies, no I/O. State + equations. Runs in Node and in the browser.
agents/   Controllers: LLM adapters, decision protocol, mocks, rule-based baseline. Needs network.
server/   Express API, worker-thread jobs, SSE, Postgres persistence.
web/      React + React Three Fiber. Renders state; never computes economics.
```

Dependencies point one way: `web -> engine` (definitions only), `server -> agents -> engine`.
The engine knows nothing about HTTP, databases, LLMs or rendering.

## One authoritative state

`engine` owns a plain-JSON `Simulation` state. For each town:

| Part | Contents |
|---|---|
| `v` | Every registry parameter, `v.<domain>.<name>`. The registry defines it, the systems update it. |
| `ledger` | Double-entry balances in integer paise: treasury, households, firms, external. |
| `buildings` | Persistent spatial objects with cost, progress, condition, crew, cause. |
| `gov` | Constitution (versioned), offices, departments, laws, bills, courts, cases, elections. |
| `mod` | Effects currently in force from laws, opportunities and local crises. |

The map, charts, inspector and reports are all projections of this state. A building appears on
the map only because an entry exists in `buildings`, and an entry can only be created by the
initial world definition or by a validated action.

## A simulated day

1. **World** (shared): weather, market prices, scheduled events. Identical for all towns.
2. **Decisions** submitted after yesterday's observation are validated, then executed.
3. **Policy queue**: changes whose implementation delay has elapsed take effect.
4. **Physical systems**: population, labour, energy, water, agriculture, industry, construction.
5. **Money**: wages, taxes, consumption, trade, programmes, debt. All through the ledger.
6. **Outcomes**: prices, health, education, environment, housing, safety, institutions, society.
7. **Aggregation**: GDP, indices, score. **Invariants** are asserted; a violation stops the run.
8. **Observation**: controllers see end-of-day state and decide for tomorrow.

Every controller sees the same schema on the same days, and its actions land with the same
one-day latency.

## Reproducibility

Randomness is *stateless*: `rand(seed, stream, day, label, index)` hashes its arguments. There is
no generator state to save or to desynchronise. Two consequences matter:

- **Common random numbers.** All towns draw from the same stream, so two towns making identical
  choices get identical results, and differences between towns come from decisions, not luck.
- **Exact replay.** Seed + configuration + decision log reproduces any day bit-for-bit. LLM output
  is not reproducible, so recorded decisions are the event source.

Persistence stores a per-day parameter vector, a per-day render frame, and full checkpoints every
few days. Any day can be rebuilt from the nearest checkpoint by replaying recorded decisions.

## Decision protocol

`observe -> model -> parse -> validate -> execute -> record -> evaluate`

- The static contract (rules, action schema, catalogue) is one cacheable system prompt, generated
  from the same action definitions the validator uses, so docs and enforcement cannot drift.
- The observation is compact JSON: headline state, *changes* since the last decision, warnings,
  domain detail relevant to those warnings, outcomes of past decisions, institutional memory.
- Models request more with `observation_requests`, served once in the same cycle.
- Output is untrusted. It is parsed, checked against the schema, then checked against treasury,
  borrowing limits, land, crews, prerequisites, the constitution and the law. Rejections carry a
  machine-readable code and are shown to the model next time.
- **Failures are never papered over.** Timeout, HTTP error or unparsable output means *existing
  policies stay in force*, and the day is recorded as a fallback. No substitute decision is made.
- **Requests fit the provider.** Profiles carry per-minute and per-day limits. A shared limiter spaces
  requests, the observation is shortened when a request would exceed a minute's allowance (it then
  says what was left out), and a request refused as too large is sent once more, shorter. When a daily
  quota runs out the run pauses, or continues on existing policies if you chose that.

Adapters: OpenAI-compatible chat completions (Groq, OpenRouter, Mistral, Together, OpenAI, Ollama,
vLLM), Gemini, and Anthropic. Keys come from environment variables only; run configurations store
the *name* of the variable.

## Decision quality by counterfactual replay

"Best and worst decisions" are measured, not guessed. Because runs replay exactly, the analysis job
re-runs the year with one decision removed and everything else held fixed; the difference in the
final score is that decision's effect. This is a leave-one-out effect, so decisions that only work
in combination are under-credited. The report says so.

## Persistence

PostgreSQL. With `DATABASE_URL` set the server uses `pg`; otherwise it runs the same schema and SQL
on PGlite (Postgres compiled to WASM) in `./data/pg`, so a laptop needs no database install.

**Redis is deliberately not used.** Runs execute in worker threads of one server process, which
already gives ordered commands and isolation, and the hot reads are per-run frames held in memory.
Redis becomes worthwhile when workers move to other machines; `server/src/jobs/manager.js` is the
seam for that.

## Live updates

A run executes in a worker thread and posts one frame per simulated day. The server persists frames
in batched transactions and streams them by SSE. The client keeps frames outside React state and
the render loop reads them directly, so a 50x run does not cause React re-renders per day.

## Rendering on integrated graphics

One WebGL context. One instanced mesh per building type per town, procedurally built low-poly
geometry with vertex colours, no textures. Comparison mode draws four scissored viewports of the
same scene. Quality tiers drop shadows, pixel ratio and ambient activity. A Canvas-2D renderer
reads the same frames when WebGL is unavailable or too slow.

## Documents

- [ECONOMIC_MODEL.md](ECONOMIC_MODEL.md): equations, assumptions, known simplifications.
- [GOVERNANCE.md](GOVERNANCE.md): how institutional choices become mechanics.

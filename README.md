# Four Towns

A simulator that puts four small civilizations side by side for one year. All four start equal: the
same land, 1,000 people, ₹10 crore and no debt, and they face the same world events. Three are
governed by AI models that you choose. The fourth, Delta, follows fixed rules and never calls a model.

Each town writes its own constitution, passes laws, builds, taxes, trades and makes treaties. You watch
it in 3D or 2D, look into any of 610 parameters, and get a report at the end that says which town
did best, on what, and which decisions mattered.

## Start

You need Node.js 22.12 or newer (20.19 also works). No database install is needed.

```
npm install
npm run dev
```

Open http://localhost:5310. Choose **New run**, pick a controller for each town and press play. The
three scripted stand-ins (growth, people and sustainability first) work without any key and are good
for a first look: a full year takes well under a minute.

For normal use without the development tools:

```
npm run build
npm start
```

This serves the app and the API together at http://localhost:4310.

## Use real AI models

Copy `.env.example` to `.env` and add the keys you have. Keys are read when a run starts, so you do
not need to restart. They stay on the server: they are never sent to the browser, stored with a run
or written to a log.

| Provider | Variable | Ready to use |
|---|---|---|
| Groq | `GROQ_API_KEY` | GPT-OSS 120B, GPT-OSS 20B, Qwen 3.8 27B |
| Anthropic | `ANTHROPIC_API_KEY` | Claude Opus 5.6 |
| OpenRouter, Gemini, OpenAI, Mistral, Together | see `.env.example` | Type a model name in the New run form |
| Ollama on this computer | none | Qwen3 4B, or another model you have pulled. Slow without a graphics card: allow minutes per decision |

**Groq's free tier** allows about 100 requests a day per model, 8,000 tokens a minute and 200,000
tokens a day. A town makes about 69 decisions a year at roughly 6,000 tokens each, so a full year
takes about two to three days of the free allowance. When the allowance runs out the run pauses and
says so; press Resume the next day. For a quick look, use 28 days with a decision every 7 days.

**Claude Opus 5.6** needs an organization with 30-day data retention. If the model declines a request,
the decision is recorded as a refusal and the town's existing policies continue. Another model never
steps in, because that would change who governs the town. To allow it, set
`"refusalFallback": true` in the profile.

### Add or change a model

Edit `config/models.json`. An entry with the id of a built-in profile changes that profile. A new id
adds one:

```json
{
  "profiles": [
    {
      "id": "my-model",
      "label": "My model",
      "kind": "openai",
      "provider": "OpenRouter",
      "endpoint": "https://openrouter.ai/api/v1",
      "keyEnv": "OPENROUTER_API_KEY",
      "model": "vendor/model-name",
      "temperature": 0.4,
      "maxOutputTokens": 3000,
      "timeoutMs": 90000,
      "retries": 3,
      "limits": { "rpm": 20, "tpm": 30000, "rpd": 1000 },
      "price": { "input": 0.5, "output": 1.5 }
    }
  ]
}
```

`kind` is `openai` (any compatible API), `gemini`, `anthropic` or `mock`. `keyEnv` is the *name* of
the variable, never the key. Prices are in USD per million tokens and only feed the cost estimate.
Check the built-in prices against your provider before relying on them.

## What a run does

- **Controls.** Play, pause, one day, 1x to 50x, next month, to the end. Every day is saved as it
  happens, so you can close the app and resume later, or scroll back to any day.
- **Failures are visible.** If a model times out or returns something unusable, the town keeps its
  current policies and the day is marked as a fallback. No other controller fills in.
- **Decisions are checked.** An action that breaks the budget, the constitution or the rules is
  rejected with a reason, and the model sees that reason next time.
- **Reports** for the year, quarters, months and weeks, with CSV and JSON downloads.
- **Best and worst decisions.** After a run, the year is replayed with one decision removed at a time.
  The change in the final score is that decision's effect. Decisions that only work together are
  under-credited.
- **Experiments** repeat a setup over several seeds and give mean, median, best, worst, variance and
  a 95% confidence interval.

## Reading the results

One run is one draw of events. A lead of a point or two in a single run says little. Compare at least
8 seeds before you conclude that one controller is better, and change one thing at a time.

The equations are reasonable assumptions, not estimates from data. See
[the economic model](docs/ECONOMIC_MODEL.md) and [the governance model](docs/GOVERNANCE.md), which
list the strongest assumptions and known simplifications.

The same seed, settings and decisions always give the same result. AI models do not repeat
themselves exactly, so their decisions are recorded and replayed from the record.

## From the terminal

```
npm run simulate -- --seed monsoon --out data/reports
npm run simulate -- --help
```

This runs a year without the server and prints the ranking. The three scripted controllers are the
default; `--alpha groq-gpt-oss-120b` and similar options use real models, with the keys from `.env`.

## Database

By default data is kept in `data/` with an embedded PostgreSQL. To use a server instead:

```
docker compose up -d
```

Then set `DATABASE_URL=postgres://fourtowns:fourtowns@127.0.0.1:5442/fourtowns` in `.env` and
restart. Runs do not move between the two databases.

Redis is not used. All runs live in one server process, so it would add a service without a benefit.
[The architecture notes](docs/ARCHITECTURE.md) explain where it would fit.

## Tests

```
npm test
```

This covers the engine (money conservation, identical starts, exact replay, action checks), the
controllers (parsing, failures, limits, no cross-town information) and the server (runs, resume,
exports, experiments).

## Safety

The server listens on 127.0.0.1 and has no accounts. Do not expose it to a network unless you put
your own access control in front of it.

## Layout

| Folder | Contents |
|---|---|
| `engine/` | Simulation: state and equations, no dependencies |
| `agents/` | Model adapters, decision format, scripted controllers and Delta's rules |
| `server/` | API, background runs, database |
| `web/` | The app |
| `docs/` | Architecture, economic model, governance model |

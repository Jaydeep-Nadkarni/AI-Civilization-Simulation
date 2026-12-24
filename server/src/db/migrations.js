// Each entry runs once, in order, inside a transaction. Never edit an entry that has shipped: add one.
export const MIGRATIONS = [`
create table runs (
  id text primary key, name text not null, seed text not null, days int not null, status text not null, day int not null default 0,
  config jsonb not null, options jsonb not null, controllers jsonb not null, reason jsonb, final jsonb,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), finished_at timestamptz
);
create table towns (
  run_id text not null references runs on delete cascade, town text not null, name text not null, controller jsonb not null, founding jsonb, map jsonb, base jsonb,
  primary key (run_id, town)
);
create table town_days (
  run_id text not null references runs on delete cascade, town text not null, day int not null, score real not null, params real[] not null,
  penalties jsonb not null, crises jsonb not null, flows jsonb not null, spending jsonb not null, frame bytea not null,
  primary key (run_id, day, town)
);
create table town_roads (
  run_id text not null references runs on delete cascade, town text not null, day int not null, tile int not null, access boolean not null,
  primary key (run_id, town, tile)
);
create table town_log (
  id bigint generated always as identity primary key, run_id text not null references runs on delete cascade, town text not null, day int not null, category text not null, text text not null, tone int not null, data jsonb not null
);
create index town_log_run on town_log (run_id, day);
create table decisions (
  run_id text not null references runs on delete cascade, id text not null, town text not null, day int not null, observed int not null, status text not null, score_then real,
  analysis text, goals jsonb, risk jsonb, forecast jsonb, forecast_results jsonb not null default '[]', requests jsonb, memory text, rules jsonb, notes jsonb, error text, message text, effect real,
  primary key (run_id, id)
);
create index decisions_day on decisions (run_id, day);
create table actions (
  run_id text not null, decision_id text not null, idx int not null, type text not null, submitted jsonb, params jsonb, reason text, status text not null, code text, message text, cost double precision, result jsonb not null,
  primary key (run_id, decision_id, idx), foreign key (run_id, decision_id) references decisions (run_id, id) on delete cascade
);
create table llm_calls (
  id bigint generated always as identity primary key, run_id text not null references runs on delete cascade, town text not null, decision_id text, purpose text not null, provider text, model text, served text,
  ok boolean not null, error text, message text, input_tokens int not null, output_tokens int not null, cached_tokens int not null, cost double precision, latency_ms int not null, at timestamptz not null
);
create index llm_calls_run on llm_calls (run_id);
create table world_events (
  run_id text not null references runs on delete cascade, id text not null, type text not null, name text not null, polarity text not null, start_day int not null, end_day int not null, severity real not null, cause text,
  primary key (run_id, id)
);
create table checkpoints (
  run_id text not null references runs on delete cascade, day int not null, state bytea not null, primary key (run_id, day)
);
create table run_state (run_id text primary key references runs on delete cascade, day int not null, state bytea not null);
create table reports (run_id text primary key references runs on delete cascade, report jsonb not null, created_at timestamptz not null default now());
create table experiments (
  id text primary key, name text not null, status text not null, spec jsonb not null, seeds jsonb not null, results jsonb not null default '[]', error text, created_at timestamptz not null default now(), finished_at timestamptz
)
`];

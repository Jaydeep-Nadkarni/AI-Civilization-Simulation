// Statistics over repeated runs. Seeds are the unit of replication, and every seed gives all towns the
// same shocks, so comparisons between towns are paired by seed.
const T95 = [0, 12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.16, 2.145, 2.131, 2.12, 2.11, 2.101, 2.093, 2.086, 2.08, 2.074, 2.069, 2.064, 2.06, 2.056, 2.052, 2.048, 2.045, 2.042];
export const tCritical = (df) => (df < 1 ? NaN : df < T95.length ? T95[df] : 1.96 + 2.5 / df);

export function summarise(xs) {
  const n = xs.length; if (!n) return { n: 0 };
  const s = [...xs].sort((a, b) => a - b); const mean = xs.reduce((a, b) => a + b, 0) / n;
  const median = n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
  const variance = n > 1 ? xs.reduce((a, x) => a + (x - mean) ** 2, 0) / (n - 1) : null; const sd = variance === null ? null : Math.sqrt(variance);
  // Below three runs an interval says nothing useful, so none is reported.
  const half = n >= 3 ? tCritical(n - 1) * (sd / Math.sqrt(n)) : null;
  return { n, mean, median, min: s[0], max: s[n - 1], variance, sd, ci95: half === null ? null : [mean - half, mean + half] };
}

/** runs: [{ seed, results: { town: { score, kpis } } }] */
export function compareRuns(runs, towns, metrics) {
  const pick = (r, t, m) => (m === 'score' ? r.results[t].score : r.results[t].kpis[m]);
  const summary = {}; for (const t of towns) { summary[t] = {}; for (const m of metrics) summary[t][m] = summarise(runs.map((r) => pick(r, t, m)).filter(Number.isFinite)); }
  const wins = Object.fromEntries(towns.map((t) => [t, 0]));
  for (const r of runs) { const best = Math.max(...towns.map((t) => r.results[t].score)); for (const t of towns) if (r.results[t].score === best) { wins[t] += 1; break; } }
  const pairs = [];
  for (let i = 0; i < towns.length; i++) for (let j = i + 1; j < towns.length; j++) {
    const d = summarise(runs.map((r) => r.results[towns[i]].score - r.results[towns[j]].score));
    pairs.push({ a: towns[i], b: towns[j], ...d, separated: d.ci95 ? d.ci95[0] > 0 || d.ci95[1] < 0 : null });
  }
  return { runs: runs.length, summary, wins, pairs, order: [...towns].sort((a, b) => summary[b].score.mean - summary[a].score.mean) };
}

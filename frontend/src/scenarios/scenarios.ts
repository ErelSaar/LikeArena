import type {
  ArenaModel, ResourceData, Scenario, ScenarioControl, ScenarioResponse, ScenarioSet, VariableData,
} from '../modules/types';

// ---------------------------------------------------------------------------
// Process Analyzer (Arena PAN): scenarios that change controls (resource
// capacities, variable initial values, number of replications, or the whole
// program), run with the same random number seed (common random numbers), and
// compared on chosen responses with 95% confidence intervals.
// ---------------------------------------------------------------------------

export const emptyScenarioSet = (): ScenarioSet => ({ controls: [], responses: [], scenarios: [], programs: [] });

export const controlKey = (c: ScenarioControl): string => `${c.kind}:${c.name}`;
export const responseKey = (r: ScenarioResponse): string => `${r.category}|${r.name}|${r.stat}`;

export function controlLabel(c: ScenarioControl): string {
  return c.kind === 'resource' ? `${c.name} (capacity)` : `${c.name} (initial value)`;
}

/** "WaitingTime" -> "Waiting Time", "VACost" -> "VA Cost". */
export function statLabel(stat: string): string {
  return stat.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2');
}

export const responseLabel = (r: ScenarioResponse): string => `${r.name} · ${statLabel(r.stat)}`;

/** Controls that can be varied in this model. */
export function availableControls(model: ArenaModel): ScenarioControl[] {
  return [
    ...model.dataModules.resources.filter(r => r.type === 'Fixed Capacity').map(r => ({ kind: 'resource' as const, name: r.name })),
    ...model.dataModules.variables.map(v => ({ kind: 'variable' as const, name: v.name })),
  ];
}

const findResource = (m: ArenaModel, name: string): ResourceData | undefined =>
  m.dataModules.resources.find(r => r.name.toLowerCase() === name.toLowerCase());
const findVariable = (m: ArenaModel, name: string): VariableData | undefined =>
  m.dataModules.variables.find(v => v.name.toLowerCase() === name.toLowerCase());

/** The model's own value of a control (shown when a scenario leaves the cell empty). */
export function controlDefault(model: ArenaModel, c: ScenarioControl): string {
  if (c.kind === 'resource') {
    const r = findResource(model, c.name);
    return r ? String(r.capacity) : '';
  }
  const v = findVariable(model, c.name);
  return v ? String(v.initialValue ?? 0) : '';
}

export function programName(set: ScenarioSet, programId: string): string {
  return programId ? set.programs.find(p => p.id === programId)?.name ?? '(missing program)' : 'This model';
}

/** The model a scenario runs: its program with the scenario's control values and replications. */
export function applyScenario(base: ArenaModel, set: ScenarioSet, sc: Scenario): { model?: ArenaModel; error?: string } {
  let source = base;
  if (sc.program) {
    const p = set.programs.find(x => x.id === sc.program);
    if (!p) return { error: 'Its program was removed.' };
    source = p.model;
  }
  const model: ArenaModel = structuredClone({ ...source, scenarios: undefined });
  delete model.scenarios;
  const where = sc.program ? `program '${programName(set, sc.program)}'` : 'this model';
  for (const c of set.controls) {
    const raw = (sc.values[controlKey(c)] ?? '').trim();
    if (!raw) continue;
    if (c.kind === 'resource') {
      const r = findResource(model, c.name);
      if (!r) return { error: `Resource '${c.name}' is not in ${where}.` };
      if (r.type !== 'Fixed Capacity') return { error: `Resource '${c.name}' is not Fixed Capacity in ${where}.` };
      const n = Number(raw);
      if (!Number.isInteger(n) || n < 1) return { error: `${c.name} capacity must be a whole number ≥ 1 (got "${raw}").` };
      r.capacity = n;
    } else {
      const v = findVariable(model, c.name);
      if (!v) return { error: `Variable '${c.name}' is not in ${where}.` };
      const parts = raw.split(',').map(s => s.trim());
      if (parts.some(s => s === '' || !Number.isFinite(Number(s)))) {
        return { error: `${c.name} must be a number (or comma-separated numbers for an array), got "${raw}".` };
      }
      v.initialValue = parts.length === 1 ? Number(parts[0]) : parts.join(', ');
    }
  }
  if (!Number.isInteger(sc.replications) || sc.replications < 1) return { error: 'Replications must be a whole number ≥ 1.' };
  model.runSetup = { ...model.runSetup, replications: sc.replications };
  return { model };
}

// ---- results -------------------------------------------------------------------

type PerReplication = Record<string, unknown>[];

/** Replication values of a response (null statistics, e.g. no observations, are left out). */
export function responseValues(perReplication: PerReplication, r: ScenarioResponse): number[] {
  const out: number[] = [];
  for (const rep of perReplication) {
    const v = ((rep[r.category] as Record<string, Record<string, unknown>> | undefined)?.[r.name])?.[r.stat];
    if (typeof v === 'number' && Number.isFinite(v)) out.push(v);
  }
  return out;
}

/** Every statistic in a run's report, as possible responses. */
export function responsesIn(perReplication: PerReplication): ScenarioResponse[] {
  const out: ScenarioResponse[] = [];
  const seen = new Set<string>();
  for (const rep of perReplication) {
    for (const [category, elements] of Object.entries(rep)) {
      if (!elements || typeof elements !== 'object' || Array.isArray(elements)) continue;
      for (const [name, stats] of Object.entries(elements as Record<string, unknown>)) {
        if (!stats || typeof stats !== 'object') continue;
        for (const [stat, v] of Object.entries(stats as Record<string, unknown>)) {
          const r = { category, name, stat };
          if (typeof v !== 'number' || seen.has(responseKey(r))) continue;
          seen.add(responseKey(r));
          out.push(r);
        }
      }
    }
  }
  return out;
}

// ---- statistics --------------------------------------------------------------------

const T975 = [12.7062, 4.3027, 3.1824, 2.7764, 2.5706, 2.4469, 2.3646, 2.306, 2.2622, 2.2281, 2.201, 2.1788,
  2.1604, 2.1448, 2.1314, 2.1199, 2.1098, 2.1009, 2.093, 2.086, 2.0796, 2.0739, 2.0687, 2.0639, 2.0595, 2.0555,
  2.0518, 2.0484, 2.0452, 2.0423];

/** 0.975 quantile of Student's t (95% two-sided confidence), for any df >= 1. */
export function tQuantile975(df: number): number {
  if (!(df >= 1)) return NaN;
  if (df <= 30) {
    const lo = Math.floor(df), hi = Math.ceil(df);
    const a = T975[lo - 1], b = T975[hi - 1];
    return a + (b - a) * (df - lo);
  }
  // Cornish-Fisher expansion around the normal quantile (error < 1e-4 for df > 30).
  const z = 1.959964;
  const g1 = (z ** 3 + z) / 4;
  const g2 = (5 * z ** 5 + 16 * z ** 3 + 3 * z) / 96;
  const g3 = (3 * z ** 7 + 19 * z ** 5 + 17 * z ** 3 - 15 * z) / 384;
  return z + g1 / df + g2 / df ** 2 + g3 / df ** 3;
}

export interface Interval {
  n: number;
  mean: number;
  /** 95% half width; null with fewer than 2 values. */
  halfWidth: number | null;
}

export function meanInterval(values: number[]): Interval | null {
  const n = values.length;
  if (!n) return null;
  const mean = values.reduce((a, b) => a + b, 0) / n;
  if (n < 2) return { n, mean, halfWidth: null };
  const v = values.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1);
  return { n, mean, halfWidth: tQuantile975(n - 1) * Math.sqrt(v / n) };
}

export interface Comparison {
  method: 'paired-t' | 'welch';
  /** Mean of A - B. */
  diff: number;
  halfWidth: number;
  lo: number;
  hi: number;
  /** The 95% interval excludes 0: the scenarios differ. */
  significant: boolean;
}

/**
 * 95% confidence interval for mean(A) - mean(B). With the same number of
 * replications the runs share random numbers (same seed), so the paired-t
 * interval is used (Arena PAN / Output Analyzer); otherwise Welch's interval.
 */
export function compareMeans(a: number[], b: number[]): Comparison | null {
  if (a.length < 2 || b.length < 2) return null;
  if (a.length === b.length) {
    const d = meanInterval(a.map((x, i) => x - b[i]))!;
    const hw = d.halfWidth ?? 0;
    return { method: 'paired-t', diff: d.mean, halfWidth: hw, lo: d.mean - hw, hi: d.mean + hw, significant: d.mean - hw > 0 || d.mean + hw < 0 };
  }
  const ma = a.reduce((s, x) => s + x, 0) / a.length;
  const mb = b.reduce((s, x) => s + x, 0) / b.length;
  const va = a.reduce((s, x) => s + (x - ma) ** 2, 0) / (a.length - 1) / a.length;
  const vb = b.reduce((s, x) => s + (x - mb) ** 2, 0) / (b.length - 1) / b.length;
  const se = Math.sqrt(va + vb);
  const diff = ma - mb;
  if (se === 0) return { method: 'welch', diff, halfWidth: 0, lo: diff, hi: diff, significant: diff !== 0 };
  const df = (va + vb) ** 2 / (va ** 2 / (a.length - 1) + vb ** 2 / (b.length - 1));
  const hw = tQuantile975(df) * se;
  return { method: 'welch', diff, halfWidth: hw, lo: diff - hw, hi: diff + hw, significant: diff - hw > 0 || diff + hw < 0 };
}

/**
 * Best scenario for a response (lowest or highest mean), and the scenarios
 * whose difference from it is not statistically significant (95%).
 */
export function identifyBest(values: { id: string; values: number[] }[], goal: 'min' | 'max'):
  { best: string; tied: string[] } | null {
  const withData = values.filter(v => v.values.length > 0);
  if (!withData.length) return null;
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const sign = goal === 'min' ? 1 : -1;
  const best = withData.reduce((b, v) => (sign * mean(v.values) < sign * mean(b.values) ? v : b));
  const tied = withData.filter(v => v.id !== best.id && !compareMeans(v.values, best.values)?.significant).map(v => v.id);
  return { best: best.id, tied };
}

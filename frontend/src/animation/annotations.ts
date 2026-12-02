import type { ArenaModel, MatchConfig, ProcessConfig, TimeUnit } from '../modules/types';

// Pure helpers for the Animate toolbar objects (clock, date, variable, level,
// plot, histogram, queue). Everything is a function of the simulated time.

const HOURS_PER_UNIT: Record<TimeUnit, number> = { Seconds: 1 / 3600, Minutes: 1 / 60, Hours: 1, Days: 24 };

/** Simulated time (in base units) as hours, using Hours Per Day for days. */
export function elapsedHours(time: number, baseUnit: TimeUnit, hoursPerDay = 24): number {
  return time * (baseUnit === 'Days' ? hoursPerDay : HOURS_PER_UNIT[baseUnit] ?? 1 / 60);
}

function parseHHMM(text: string | undefined): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec((text ?? '').trim());
  if (!m) return 0;
  return (Number(m[1]) % 24) * 60 + Math.min(59, Number(m[2]));
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Arena Clock: start time + simulated time, as hh:mm (24 h) or h:mm AM/PM. */
export function formatClock(time: number, baseUnit: TimeUnit, startTime = '00:00', format: '24h' | '12h' = '24h', hoursPerDay = 24): string {
  const total = parseHHMM(startTime) + Math.floor(elapsedHours(time, baseUnit, hoursPerDay) * 60 + 1e-9);
  const minutes = ((total % 1440) + 1440) % 1440;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (format === '12h') return `${h % 12 === 0 ? 12 : h % 12}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`;
  return `${pad(h)}:${pad(m)}`;
}

/** Arena Date: start date and time + simulated time, as dd/mm/yyyy hh:mm. */
export function formatDate(time: number, baseUnit: TimeUnit, startDate = '2026-01-01', startTime = '00:00', hoursPerDay = 24): string {
  const [y, mo, d] = startDate.split('-').map(Number);
  const base = Date.UTC(y || 2026, (mo || 1) - 1, d || 1) + parseHHMM(startTime) * 60_000;
  const at = new Date(base + Math.floor(elapsedHours(time, baseUnit, hoursPerDay) * 3_600_000 + 1e-6));
  return `${pad(at.getUTCDate())}/${pad(at.getUTCMonth() + 1)}/${at.getUTCFullYear()} ${pad(at.getUTCHours())}:${pad(at.getUTCMinutes())}`;
}

/** Last sampled value at or before time t (samples are in time order). */
export function valueAt(series: { t: number[]; v: number[] } | undefined, t: number): number | null {
  if (!series || !series.t.length || series.t[0] > t) return null;
  let lo = 0, hi = series.t.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (series.t[mid] <= t) lo = mid; else hi = mid - 1;
  }
  return series.v[lo];
}

/** Share of time (0..1) the expression spent in each of `cells` bins between min and max, up to time t. */
export function timeHistogram(series: { t: number[]; v: number[] } | undefined, t: number, min: number, max: number, cells: number): number[] {
  const bins = new Array(Math.max(1, cells)).fill(0);
  if (!series || !series.t.length || !(max > min)) return bins;
  const width = (max - min) / bins.length;
  let total = 0;
  for (let i = 0; i < series.t.length && series.t[i] <= t; i++) {
    const end = Math.min(t, i + 1 < series.t.length ? series.t[i + 1] : t);
    const dt = end - series.t[i];
    if (dt <= 0) continue;
    const k = Math.min(bins.length - 1, Math.max(0, Math.floor((series.v[i] - min) / width)));
    bins[k] += dt;
    total += dt;
  }
  return total > 0 ? bins.map(b => b / total) : bins;
}

/** Queue names the model defines ("Process 1.Queue", "Pair.Queue2", ...) and the module that owns each. */
export function queueModules(model: ArenaModel): Record<string, string> {
  const out: Record<string, string> = {};
  for (const n of model.nodes) {
    const name = n.config.name;
    if ((n.type === 'Process' && (n.config as ProcessConfig).action.startsWith('Seize'))
      || ['Seize', 'Hold', 'Batch', 'Request', 'Access'].includes(n.type)) {
      out[`${name}.Queue`] = n.id;
    }
    if (n.type === 'Match') {
      const k = Number((n.config as MatchConfig).numberToMatch) || 2;
      for (let i = 1; i <= k; i++) out[`${name}.Queue${i}`] = n.id;
    }
  }
  return out;
}

export const num = (text: string | number | undefined, fallback: number): number => {
  const v = Number(text);
  return text === undefined || text === '' || !Number.isFinite(v) ? fallback : v;
};

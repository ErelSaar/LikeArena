import type { Distribution, DistributionType } from './types';

// Distributions as Arena expressions ("EXPO(10)", "TRIA(1, 2, 3)", "5"), used
// by the module spreadsheets where a distribution is one editable cell.

const PARAMS: Partial<Record<DistributionType, (keyof Distribution)[]>> = {
  EXPO: ['mean'],
  NORM: ['mean', 'stdDev'],
  TRIA: ['min', 'mode', 'max'],
  UNIF: ['min', 'max'],
  WEIB: ['scale', 'shape'],
  ERLA: ['expMean', 'kValue'],
  LOGN: ['logMean', 'logStdDev'],
  BETA: ['beta', 'alpha'],
  GAMM: ['scale', 'shape'],
};

export function formatDist(d: Distribution): string {
  if (d.type === 'Constant') return String(d.value ?? 0);
  if (d.type === 'Expression') return d.expression ?? '';
  if (d.type === 'Schedule') return `Schedule: ${d.scheduleName ?? ''}`;
  const keys = PARAMS[d.type] ?? [];
  return `${d.type}(${keys.map(k => d[k] ?? 0).join(', ')})`;
}

/** Parses the cell text back into a typed distribution, keeping its units. */
export function parseDist(text: string, units: Distribution['units']): Distribution {
  const t = text.trim();
  if (t !== '' && Number.isFinite(Number(t))) return { type: 'Constant', value: Number(t), units };
  const sched = /^schedule\s*:\s*(.+)$/i.exec(t);
  if (sched) return { type: 'Schedule', scheduleName: sched[1].trim(), units };
  const m = /^([A-Za-z]{4})\s*\(([^()]*)\)$/.exec(t);
  if (m) {
    const type = m[1].toUpperCase() as DistributionType;
    const keys = PARAMS[type];
    const args = m[2].split(',').map(x => x.trim());
    if (keys && args.length === keys.length && args.every(a => a !== '' && Number.isFinite(Number(a)))) {
      const d: Distribution = { type, units };
      keys.forEach((k, i) => { (d as unknown as Record<string, number>)[k] = Number(args[i]); });
      return d;
    }
  }
  return { type: 'Expression', expression: t, units };
}

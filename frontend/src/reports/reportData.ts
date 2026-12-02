import type { ReportCategory, SimResults, StatSummary, SummaryRow } from '../store/runStore';

// Report contents (Arena Category Overview / Category by Replication) and CSV export.

export interface StatDef {
  key: string;
  label: string;
  kind: 'time' | 'count' | 'number' | 'fraction' | 'cost' | 'percent';
}

interface GroupDef {
  title: string;
  stats: StatDef[];
}

interface SectionDef {
  id: string;
  title: string;
  category: ReportCategory;
  groups: GroupDef[];
}

const T = (key: string, label: string): StatDef => ({ key, label, kind: 'time' });
const C = (key: string, label: string): StatDef => ({ key, label, kind: 'count' });
const N = (key: string, label: string): StatDef => ({ key, label, kind: 'number' });
const F = (key: string, label: string): StatDef => ({ key, label, kind: 'fraction' });
const M = (key: string, label: string): StatDef => ({ key, label, kind: 'cost' });
const P = (key: string, label: string): StatDef => ({ key, label, kind: 'percent' });

// Arena costing (reported only when a cost rate is set in the Entity or Resource spreadsheet).
const ALLOCATION_COSTS = [M('VACost', 'VA Cost'), M('NVACost', 'NVA Cost'), M('WaitCost', 'Wait Cost'),
  M('TransferCost', 'Transfer Cost'), M('OtherCost', 'Other Cost')];

export const SECTIONS: SectionDef[] = [
  { id: 'kpi', title: 'Key Performance Indicators', category: 'system', groups: [
    { title: 'System', stats: [C('NumberOut', 'Number Out')] },
    { title: 'Costs', stats: [M('TotalCost', 'Total Cost'), M('EntityCost', 'Entity Cost (Holding)'), M('ResourceCost', 'Resource Cost')] },
    { title: 'Cost Allocated to Entities', stats: ALLOCATION_COSTS },
  ] },
  { id: 'entity', title: 'Entity', category: 'entities', groups: [
    { title: 'Time', stats: [T('VATime', 'VA Time'), T('NVATime', 'NVA Time'), T('WaitTime', 'Wait Time'),
      T('TransferTime', 'Transfer Time'), T('OtherTime', 'Other Time'), T('TotalTime', 'Total Time')] },
    { title: 'Cost per Entity', stats: [...ALLOCATION_COSTS, M('TotalCost', 'Total Cost')] },
    { title: 'Other', stats: [C('NumberIn', 'Number In'), C('NumberOut', 'Number Out'), N('WIP', 'WIP')] },
  ] },
  { id: 'process', title: 'Process', category: 'processes', groups: [
    { title: 'Time per Entity', stats: [T('VATimePerEntity', 'VA Time Per Entity'), T('NVATimePerEntity', 'NVA Time Per Entity'),
      T('WaitTimePerEntity', 'Wait Time Per Entity'), T('TransferTimePerEntity', 'Transfer Time Per Entity'),
      T('OtherTimePerEntity', 'Other Time Per Entity'), T('TotalTimePerEntity', 'Total Time Per Entity')] },
    { title: 'Other', stats: [C('NumberIn', 'Number In'), C('NumberOut', 'Number Out')] },
  ] },
  { id: 'queue', title: 'Queue', category: 'queues', groups: [
    { title: 'Time', stats: [T('WaitingTime', 'Waiting Time'), T('MaxWaitingTime', 'Maximum Waiting Time')] },
    { title: 'Other', stats: [N('NumberWaiting', 'Number Waiting'), N('MaxNumberWaiting', 'Maximum Number Waiting')] },
  ] },
  { id: 'resource', title: 'Resource', category: 'resources', groups: [
    { title: 'Usage', stats: [F('InstantaneousUtilization', 'Instantaneous Utilization'), N('NumberBusy', 'Number Busy'),
      N('NumberScheduled', 'Number Scheduled'), F('ScheduledUtilization', 'Scheduled Utilization'),
      C('TotalNumberSeized', 'Total Number Seized'), F('FractionFailed', 'Fraction of Time Failed')] },
    { title: 'Cost', stats: [M('BusyCost', 'Busy Cost'), M('IdleCost', 'Idle Cost'), M('UsageCost', 'Usage Cost'),
      M('TotalCost', 'Total Cost')] },
  ] },
  // Arena Frequencies: time in each resource state (StateSet, or Idle / Busy / Failed / Inactive).
  { id: 'frequency', title: 'Frequencies — Resource States', category: 'frequencies', groups: [
    { title: 'State', stats: [P('Percent', 'Standard Percent'), C('Occurrences', 'Number of Occurrences'),
      T('AverageTime', 'Average Time')] },
  ] },
  { id: 'transporter', title: 'Transporter', category: 'transporters', groups: [
    { title: 'Usage', stats: [N('NumberBusy', 'Number Busy'), F('Utilization', 'Utilization')] },
  ] },
  { id: 'conveyor', title: 'Conveyor', category: 'conveyors', groups: [
    { title: 'Usage', stats: [N('CellsOccupied', 'Number of Cells Occupied'), F('Utilization', 'Utilization')] },
  ] },
  { id: 'tally', title: 'User Specified — Tally', category: 'tallies', groups: [
    { title: 'Tally', stats: [N('Average', 'Average'), N('Minimum', 'Minimum Value'), N('Maximum', 'Maximum Value'),
      C('Observations', 'Observations')] },
  ] },
  { id: 'counter', title: 'User Specified — Counter', category: 'counters', groups: [
    { title: 'Counter', stats: [N('Value', 'Count')] },
  ] },
  { id: 'variable', title: 'Variables', category: 'variables', groups: [
    { title: 'Time-Persistent', stats: [N('Average', 'Average'), N('Minimum', 'Minimum Value'),
      N('Maximum', 'Maximum Value'), N('FinalValue', 'Final Value')] },
  ] },
];


export const STAT_COLUMNS = ['Average', 'Half Width', 'Minimum Average', 'Maximum Average'] as const;

export function fmt(v: number | null | undefined, kind: StatDef['kind']): string {
  if (v === null || v === undefined || Number.isNaN(v)) return '—';
  if (Math.abs(v) < 1e-12) v = 0;
  if (kind === 'count' && Number.isInteger(v)) return v.toLocaleString('en-US');
  if (kind === 'count' || kind === 'cost' || kind === 'percent') return v.toFixed(2);
  return v.toFixed(4);
}

export function cells(s: StatSummary | undefined, kind: StatDef['kind']): string[] {
  if (!s) return ['—', '—', '—', '—'];
  return [fmt(s.average, kind), s.halfWidth === null ? '(Insufficient)' : fmt(s.halfWidth, kind),
    fmt(s.minimum, kind), fmt(s.maximum, kind)];
}

export function rowsWith(rows: SummaryRow[], key: string): SummaryRow[] {
  return rows.filter(r => r.stats[key]);
}

export function toCsv(results: SimResults): string {
  const esc = (x: string) => (/[",\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x);
  const lines = [['Category', 'Name', 'Statistic', ...STAT_COLUMNS].join(',')];
  for (const sec of SECTIONS) {
    for (const row of results.summary[sec.category] ?? []) {
      for (const g of sec.groups) {
        for (const st of g.stats) {
          const s = row.stats[st.key];
          if (!s) continue;
          lines.push([sec.title, row.name, st.label,
            s.average ?? '', s.halfWidth ?? 'Insufficient', s.minimum ?? '', s.maximum ?? ''].map(v => esc(String(v))).join(','));
        }
      }
    }
  }
  return lines.join('\n');
}

export type RepValues = Record<string, Record<string, Record<string, unknown>>>;

/** A replication's value of a statistic (null when it has none, e.g. no observations). */
export function repValue(rep: RepValues | undefined, category: string, name: string, key: string): number | null | undefined {
  const v = rep?.[category]?.[name]?.[key];
  return typeof v === 'number' ? v : v === null ? null : undefined;
}

/** Element names of a category in one replication, in the order of the summary. */
export function repNames(results: SimResults, rep: RepValues | undefined, category: ReportCategory): string[] {
  const present = Object.keys(rep?.[category] ?? {});
  const ordered = (results.summary[category] ?? []).map(r => r.name).filter(n => present.includes(n));
  return [...ordered, ...present.filter(n => !ordered.includes(n))];
}

/** Category by Replication as CSV: every statistic of every replication. */
export function toReplicationCsv(results: SimResults): string {
  const esc = (x: string) => (/[",\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x);
  const lines = [['Replication', 'Category', 'Name', 'Statistic', 'Value'].join(',')];
  results.perReplication.forEach((raw, i) => {
    const rep = raw as RepValues;
    for (const sec of SECTIONS) {
      for (const name of repNames(results, rep, sec.category)) {
        for (const g of sec.groups) {
          for (const st of g.stats) {
            const v = repValue(rep, sec.category, name, st.key);
            if (v === undefined) continue;
            lines.push([String(i + 1), sec.title, name, st.label, v === null ? '' : String(v)].map(esc).join(','));
          }
        }
      }
    }
  });
  return lines.join('\n');
}


import { create } from 'zustand';

/** running = waiting for the server; animating / paused = replaying the run on the canvas. */
export type RunStatus = 'idle' | 'running' | 'animating' | 'paused' | 'complete' | 'error';

export interface SimEvent {
  time: number;
  entityId: string;
  action: string;
  moduleId: string;
  data?: Record<string, unknown>;
}

/** One statistic across replications (Arena Category Overview columns). */
export interface StatSummary {
  average: number | null;
  /** 95% half width; null = "(Insufficient)" (fewer than 2 replications). */
  halfWidth: number | null;
  minimum: number | null;
  maximum: number | null;
}

export interface SummaryRow {
  name: string;
  stats: Record<string, StatSummary>;
}

export type ReportCategory =
  | 'system' | 'entities' | 'processes' | 'queues' | 'resources' | 'transporters' | 'conveyors'
  | 'tallies' | 'counters' | 'variables' | 'frequencies';

export interface HistogramBin {
  from: number;
  to: number;
  count?: number;
  percent?: number;
}

export interface SimResults {
  replications: number;
  baseTimeUnit: string;
  replicationLength: number | null;
  warmup: number;
  seed: number;
  endTimes: number[];
  summary: Record<ReportCategory, SummaryRow[]>;
  histograms: {
    tallies: Record<string, { observations: number; bins: HistogramBin[] }>;
    variables: Record<string, { bins: HistogramBin[] }>;
  };
  perReplication: Record<string, unknown>[];
}

export interface RunIssue {
  message: string;
  moduleId: string | null;
  severity: 'error' | 'warning';
}

interface RunState {
  status: RunStatus;
  events: SimEvent[];
  results: SimResults | null;
  warnings: RunIssue[];
  errors: RunIssue[];
  error: string | null;
  reportOpen: boolean;
  /** Title of the model the results belong to. */
  modelTitle: string;
  /** The event log of replication 1 is not complete yet: more pages are loaded while it animates (false once all are, or Fast-Forward). */
  eventsTruncated: boolean;
  /** Animation speed: simulated base time units per real second. */
  speed: number;

  startRun: () => void;
  finishRun: (results: SimResults, events: SimEvent[], warnings: RunIssue[], modelTitle: string, eventsTruncated?: boolean) => void;
  setStatus: (status: RunStatus) => void;
  setSpeed: (speed: number) => void;
  failRun: (message: string, errors: RunIssue[], warnings?: RunIssue[]) => void;
  setReportOpen: (open: boolean) => void;
  reset: () => void;
}

export const useRunStore = create<RunState>((set) => ({
  status: 'idle',
  events: [],
  results: null,
  warnings: [],
  errors: [],
  error: null,
  reportOpen: false,
  modelTitle: '',
  eventsTruncated: false,
  speed: 10,

  startRun: () => set({ status: 'running', error: null, errors: [] }),
  finishRun: (results, events, warnings, modelTitle, eventsTruncated = false) =>
    set({ status: 'complete', results, events, warnings, errors: [], error: null, reportOpen: false, modelTitle, eventsTruncated }),
  setStatus: (status) => set({ status }),
  setSpeed: (speed) => set({ speed }),
  failRun: (message, errors, warnings = []) =>
    set({ status: 'error', error: message, errors, warnings }),
  setReportOpen: (open) => set({ reportOpen: open }),
  reset: () => set({ status: 'idle', events: [], results: null, warnings: [], errors: [], error: null, reportOpen: false }),
}));

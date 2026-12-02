import { create } from 'zustand';
import type { ArenaModel, ScenarioSet } from '../modules/types';
import { applyScenario } from './scenarios';

// Results of Process Analyzer runs (kept for the session, not saved in the
// model file). A result is stale when the scenario's model changed after the run.

export type ScenarioStatus = 'running' | 'done' | 'error' | 'stopped';

export interface ScenarioRun {
  status: ScenarioStatus;
  error?: string;
  /** JSON of the model that was run; compared with the current one to detect stale results. */
  signature: string;
  perReplication?: Record<string, unknown>[];
  baseTimeUnit?: string;
  seconds?: number;
}

interface ScenarioRunState {
  runs: Record<string, ScenarioRun>;
  running: boolean;
  /** Runs the scenarios one after another; resolves when all are done or stopped. */
  runScenarios: (base: ArenaModel, set: ScenarioSet, ids: string[]) => Promise<void>;
  stop: () => void;
  clear: () => void;
}

let controller: AbortController | null = null;

export const signatureOf = (model: ArenaModel): string => JSON.stringify(model);

async function runOne(model: ArenaModel, signal: AbortSignal): Promise<ScenarioRun> {
  const signature = signatureOf(model);
  const started = performance.now();
  let res: Response;
  try {
    res = await fetch('/api/simulate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, logEvents: false }),
      signal,
    });
  } catch (e) {
    if ((e as Error).name === 'AbortError') return { status: 'stopped', signature };
    return { status: 'error', signature, error: 'The simulation server is not reachable.' };
  }
  let body: unknown = null;
  try { body = await res.json(); } catch { /* not JSON */ }
  if (!res.ok) {
    const detail = (body as { detail?: unknown } | null)?.detail as { message?: string; errors?: { message: string }[] } | string | undefined;
    const msg = typeof detail === 'string' ? detail
      : detail?.errors?.length ? `${detail.message ?? 'Error'} ${detail.errors.slice(0, 3).map(e => e.message).join(' ')}`
        : detail?.message ?? `The run failed (HTTP ${res.status}).`;
    return { status: 'error', signature, error: msg };
  }
  const results = (body as { results: { perReplication: Record<string, unknown>[]; baseTimeUnit: string } }).results;
  return {
    status: 'done', signature, perReplication: results.perReplication, baseTimeUnit: results.baseTimeUnit,
    seconds: (performance.now() - started) / 1000,
  };
}

export const useScenarioRunStore = create<ScenarioRunState>((set, get) => ({
  runs: {},
  running: false,

  runScenarios: async (base, scenarioSet, ids) => {
    if (get().running) return;
    controller = new AbortController();
    const signal = controller.signal;
    set({ running: true });
    try {
      for (const id of ids) {
        if (signal.aborted) break;
        const sc = scenarioSet.scenarios.find(s => s.id === id);
        if (!sc) continue;
        const applied = applyScenario(base, scenarioSet, sc);
        if (!applied.model) {
          set(s => ({ runs: { ...s.runs, [id]: { status: 'error', signature: '', error: applied.error } } }));
          continue;
        }
        set(s => ({ runs: { ...s.runs, [id]: { status: 'running', signature: signatureOf(applied.model!) } } }));
        const run = await runOne(applied.model, signal);
        set(s => ({ runs: { ...s.runs, [id]: run } }));
      }
    } finally {
      controller = null;
      set({ running: false });
    }
  },

  stop: () => controller?.abort(),
  clear: () => set({ runs: {} }),
}));

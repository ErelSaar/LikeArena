import { createContext, useContext, useEffect, useState } from 'react';
import { useModelStore } from '../store/modelStore';
import { useUIStore } from '../store/uiStore';
import type { ArenaModel, ModuleConfig } from '../modules/types';

// ---------------------------------------------------------------------------
// Live expression check (Arena checks an expression when the field is left;
// here it is checked while typing). The backend compiles the text with the
// same parser and model names as Check Model (POST /api/expression), so the
// message is the one Check Model would give. It also returns the model's
// names for the Expression Builder.
// ---------------------------------------------------------------------------

export interface ModelNames {
  variables: { name: string; rows: number; columns: number }[];
  attributes: string[];
  queues: string[];
  resources: string[];
  counters: string[];
  stations: string[];
  sequences: string[];
}

interface CheckResponse {
  results: { expression: string; error: string | null }[];
  names: ModelNames;
}

/** The config being edited in the open module dialog (not saved yet). */
export const DraftConfigContext = createContext<ModuleConfig | null>(null);

/** The model with the open dialog's unsaved config, so names it defines (e.g. a new attribute) are known. */
export function withDraft(model: ArenaModel, nodeId: string | null, draft: ModuleConfig | null): ArenaModel {
  if (!nodeId || !draft) return model;
  return { ...model, nodes: model.nodes.map(n => (n.id === nodeId ? { ...n, config: draft } : n)) };
}

const cache = new Map<string, CheckResponse>();
const CACHE_SIZE = 200;

async function fetchCheck(model: ArenaModel, expressions: string[], signal: AbortSignal): Promise<CheckResponse> {
  const key = `${JSON.stringify(model)}\u0000${expressions.join('\u0001')}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const res = await fetch('/api/expression', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, expressions }),
    signal,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = await res.json() as CheckResponse;
  if (cache.size >= CACHE_SIZE) cache.delete(cache.keys().next().value!);
  cache.set(key, body);
  return body;
}

export type CheckStatus = 'idle' | 'ok' | 'error' | 'unavailable';

export interface CheckState {
  status: CheckStatus;
  /** The text the status is for. */
  text: string;
  error?: string;
  names?: ModelNames;
}

export const CHECK_DELAY_MS = 300;

/**
 * Checks `text` a moment after typing stops. With `withNames` the model's names
 * are fetched even for an empty text (Expression Builder).
 */
export function useExpressionCheck(text: string, { enabled = true, withNames = false } = {}): CheckState {
  const model = useModelStore(s => s.model);
  const nodeId = useUIStore(s => s.openDialogNodeId);
  const draft = useContext(DraftConfigContext);
  const [state, setState] = useState<CheckState>({ status: 'idle', text: '' });
  const trimmed = text.trim();

  useEffect(() => {
    if (!enabled || (!trimmed && !withNames)) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetchCheck(withDraft(model, nodeId, draft), trimmed ? [trimmed] : [], controller.signal)
        .then(body => {
          const r = body.results[0];
          setState({
            status: !r ? 'idle' : r.error ? 'error' : 'ok', text: trimmed, error: r?.error ?? undefined, names: body.names,
          });
        })
        .catch((e: Error) => {
          if (e.name !== 'AbortError') setState({ status: 'unavailable', text: trimmed });
        });
    }, CHECK_DELAY_MS);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [trimmed, enabled, withNames, model, nodeId, draft]);

  if (!enabled || (!trimmed && !withNames)) return { status: 'idle', text: '' };
  // While a new check is pending keep showing the last result (no flicker), but
  // never an error for text that has since been fixed: hide it until checked.
  if (state.text !== trimmed && state.status === 'error') return { ...state, status: 'idle', error: undefined };
  if (!trimmed) return { ...state, status: state.status === 'unavailable' ? 'unavailable' : 'idle', error: undefined };
  return state;
}

// ---- Expression Builder contents ------------------------------------------------

export interface BuilderItem {
  label: string;
  /** Inserted text; `|` marks where the cursor goes (removed on insert). */
  insert: string;
  help?: string;
}

export interface BuilderCategory {
  id: string;
  title: string;
  items: BuilderItem[];
  /** Shown when the category has no items. */
  empty?: string;
  /** Number of model names in it (shown after the title). */
  count?: number;
}

const DISTRIBUTIONS: BuilderItem[] = [
  { label: 'EXPO(Mean)', insert: 'EXPO(1)|', help: 'Exponential' },
  { label: 'NORM(Mean, StdDev)', insert: 'NORM(10, 2)|', help: 'Normal' },
  { label: 'TRIA(Min, Mode, Max)', insert: 'TRIA(1, 2, 3)|', help: 'Triangular' },
  { label: 'UNIF(Min, Max)', insert: 'UNIF(1, 2)|', help: 'Uniform' },
  { label: 'ERLA(ExpoMean, k)', insert: 'ERLA(1, 2)|', help: 'Erlang' },
  { label: 'GAMM(Beta, Alpha)', insert: 'GAMM(1, 2)|', help: 'Gamma (scale, shape)' },
  { label: 'WEIB(Beta, Alpha)', insert: 'WEIB(1, 2)|', help: 'Weibull (scale, shape)' },
  { label: 'LOGN(LogMean, LogStd)', insert: 'LOGN(1, 0.5)|', help: 'Lognormal (mean and standard deviation of the values)' },
  { label: 'BETA(Beta, Alpha)', insert: 'BETA(2, 3)|', help: 'Beta on [0, 1]' },
  { label: 'POIS(Mean)', insert: 'POIS(3)|', help: 'Poisson (whole numbers)' },
  { label: 'DISC(CumP1, Val1, …)', insert: 'DISC(0.3, 1, 1.0, 2)|', help: 'Discrete: cumulative probabilities ending at 1.0' },
  { label: 'CONT(CumP1, Val1, …)', insert: 'CONT(0, 1, 1.0, 3)|', help: 'Continuous empirical: cumulative probabilities ending at 1.0' },
];

const MATH: BuilderItem[] = [
  ['ABS', 'Absolute value'], ['SQRT', 'Square root'], ['EP', 'e to the power'], ['LN', 'Natural logarithm'],
  ['LOG', 'Base-10 logarithm'], ['AINT', 'Truncate to a whole number'], ['ANINT', 'Round to the nearest whole number'],
  ['SIN', 'Sine (radians)'], ['COS', 'Cosine (radians)'], ['TAN', 'Tangent (radians)'],
  ['ASIN', 'Arc sine'], ['ACOS', 'Arc cosine'], ['ATAN', 'Arc tangent'],
].map(([f, help]) => ({ label: `${f}(x)`, insert: `${f}(|)`, help }))
  .concat([
    { label: 'MN(a, b, …)', insert: 'MN(|, )', help: 'Minimum' },
    { label: 'MX(a, b, …)', insert: 'MX(|, )', help: 'Maximum' },
    { label: 'AMOD(a, b)', insert: 'AMOD(|, )', help: 'Remainder of a / b' },
    { label: 'MOD(a, b)', insert: 'MOD(|, )', help: 'Whole-number remainder of a / b' },
  ]);

const LOGIC: BuilderItem[] = [
  { label: '==  equal', insert: ' == |' }, { label: '<>  not equal', insert: ' <> |' },
  { label: '<  less than', insert: ' < |' }, { label: '<=  at most', insert: ' <= |' },
  { label: '>  greater than', insert: ' > |' }, { label: '>=  at least', insert: ' >= |' },
  { label: '.AND.', insert: ' .AND. |' }, { label: '.OR.', insert: ' .OR. |' }, { label: '.NOT.', insert: '.NOT. |' },
  { label: '( )  parentheses', insert: '(|)' },
];

export function builderCategories(names: ModelNames | undefined): BuilderCategory[] {
  const n: ModelNames = names ?? { variables: [], attributes: [], queues: [], resources: [], counters: [], stations: [], sequences: [] };
  const unknown = names ? undefined : 'The model names are not available (the simulation server is not reachable).';
  return [
    { id: 'distributions', title: 'Probability Distributions', items: DISTRIBUTIONS },
    { id: 'math', title: 'Math Functions', items: MATH },
    { id: 'logic', title: 'Logic and Comparison', items: LOGIC },
    { id: 'time', title: 'Date and Time', items: [{ label: 'TNOW', insert: 'TNOW|', help: 'Current simulation time (base time units)' }] },
    { id: 'entity', title: 'Entity', items: [
      { label: 'Entity.CreateTime', insert: 'Entity.CreateTime|', help: 'When the entity was created' },
      { label: 'Entity.SerialNumber', insert: 'Entity.SerialNumber|', help: 'Number of the entity (1, 2, …)' },
      { label: 'Entity.Station', insert: 'Entity.Station|', help: 'Station the entity is at' },
      { label: 'Entity.Sequence', insert: 'Entity.Sequence|', help: 'Sequence the entity follows' },
      { label: 'Entity.JobStep', insert: 'Entity.JobStep|', help: 'Step of its sequence' },
    ] },
    { id: 'attributes', title: 'Attributes', count: n.attributes.length, items: n.attributes.map(a => ({ label: a, insert: `${a}|` })),
      empty: unknown ?? 'No attributes: assign one in an Assign module.' },
    { id: 'variables', title: 'Variables', count: n.variables.length, items: n.variables.map(v => ({
      label: v.rows ? `${v.name}(${v.columns ? 'row, column' : 'index'})` : v.name,
      insert: v.rows ? `${v.name}(${v.columns ? '1, 1' : '1'})|` : `${v.name}|`,
      help: v.rows ? `Array ${v.rows}${v.columns ? ` × ${v.columns}` : ''}` : undefined,
    })), empty: unknown ?? 'No variables: add them in the Variable spreadsheet.' },
    { id: 'queues', title: 'Queue', count: n.queues.length, items: n.queues.map(q => ({ label: `NQ(${q})`, insert: `NQ(${q})|`, help: 'Number in queue' })),
      empty: unknown ?? 'No queues in this model.' },
    { id: 'resources', title: 'Resource', count: n.resources.length, items: n.resources.flatMap(r => [
      { label: `NR(${r})`, insert: `NR(${r})|`, help: 'Number of busy units' },
      { label: `MR(${r})`, insert: `MR(${r})|`, help: 'Capacity' },
    ]), empty: unknown ?? 'No resources in this model.' },
    { id: 'counters', title: 'Counter', count: n.counters.length, items: n.counters.map(c => ({ label: `NC(${c})`, insert: `NC(${c})|`, help: 'Counter value' })),
      empty: unknown ?? 'No counters: add a Record module of type Count.' },
    { id: 'stations', title: 'Stations and Sequences', count: n.stations.length + n.sequences.length, items: [
      ...n.stations.map(s => ({ label: s, insert: `${s}|`, help: 'Station number' })),
      ...n.sequences.map(s => ({ label: s, insert: `${s}|`, help: 'Sequence number' })),
    ], empty: unknown ?? 'No stations or sequences in this model.' },
  ];
}

/** Inserts `item` (with its `|` cursor mark) into `text` over the selection; returns the new text and cursor. */
export function insertAt(text: string, start: number, end: number, item: string): { text: string; cursor: number } {
  const mark = item.indexOf('|');
  const clean = item.replace('|', '');
  return { text: text.slice(0, start) + clean + text.slice(end), cursor: start + (mark < 0 ? clean.length : mark) };
}

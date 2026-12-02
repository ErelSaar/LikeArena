import { useModelStore } from '../store/modelStore';
import { useUIStore, type ModuleTab } from '../store/uiStore';
import type {
  ArenaModel, DecideConfig, Distribution, ModuleConfig, ProcessConfig, AssignConfig,
} from '../modules/types';
import { formatDist, parseDist } from '../modules/distText';
import { TRANSFER_SCHEMA, refOptions } from '../modules/transferSchema';
import type { ModuleType } from '../modules/types';
import { TextCell } from './cells';
import * as cmd from '../commands';

// ---------------------------------------------------------------------------
// Arena-style spreadsheet of all flowchart modules of one type. Selecting a
// module (or a palette entry) shows its type here; every cell edit is one
// undoable change, validated like the dialog.
// ---------------------------------------------------------------------------

type Cfg = Record<string, unknown>;

interface MCol {
  key: string;
  label: string;
  width: number;
  kind: 'text' | 'num' | 'select' | 'checkbox' | 'summary';
  options?: string[] | ((m: ArenaModel) => string[]);
  get?: (c: Cfg) => unknown;
  /** Returns the new config, or an error message. */
  set?: (c: Cfg, v: string | boolean) => Cfg | string;
  summary?: (c: Cfg) => string;
  /** Column is not used for this module's current settings (shown greyed). */
  inactive?: (c: Cfg) => boolean;
}

const UNITS = ['Seconds', 'Minutes', 'Hours', 'Days'];

const num = (label: string, min = -Infinity) => (c: Cfg, key: string, v: string): Cfg | string => {
  const n = Number(v);
  if (v.trim() === '' || !Number.isFinite(n) || n < min) return `${label} must be a number${min > -Infinity ? ` ≥ ${min}` : ''}.`;
  return { ...c, [key]: n };
};

const exprOrNumber = (v: string) => (v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : v.trim());

function distCols(field: string, label: string): MCol[] {
  return [
    {
      key: field, label, width: 130, kind: 'text',
      get: c => formatDist(c[field] as Distribution),
      set: (c, v) => {
        const prev = c[field] as Distribution;
        const d = parseDist(String(v), prev?.units);
        if (d.type === 'Expression' && !d.expression) return `${label} cannot be empty.`;
        return { ...c, [field]: d, ...(field === 'delay' ? { delayType: d.type } : {}) };
      },
    },
    {
      key: `${field}.units`, label: 'Units', width: 80, kind: 'select', options: UNITS,
      get: c => (c[field] as Distribution)?.units ?? 'Minutes',
      set: (c, v) => ({ ...c, [field]: { ...(c[field] as Distribution), units: v as Distribution['units'] } }),
    },
  ];
}

const nameCol: MCol = { key: 'name', label: 'Name', width: 130, kind: 'text' };

const BASIC_COLUMNS: Partial<Record<ModuleTab, MCol[]>> = {
  Create: [
    nameCol,
    { key: 'entityType', label: 'Entity Type', width: 100, kind: 'text' },
    ...distCols('timeBetweenArrivals', 'Time Between Arrivals'),
    { key: 'entitiesPerArrival', label: 'Entities per Arrival', width: 110, kind: 'text', set: (c, v) => ({ ...c, entitiesPerArrival: exprOrNumber(String(v)) }) },
    {
      key: 'maxArrivals', label: 'Max Arrivals', width: 80, kind: 'text',
      get: c => ((c.maxArrivals as number) < 0 ? 'Infinite' : c.maxArrivals),
      set: (c, v) => {
        const t = String(v).trim();
        if (t === '' || t.toLowerCase() === 'infinite') return { ...c, maxArrivals: -1 };
        const n = Number(t);
        return Number.isInteger(n) && n >= 0 ? { ...c, maxArrivals: n } : 'Max Arrivals must be a whole number or Infinite.';
      },
    },
    { key: 'firstCreation', label: 'First Creation', width: 80, kind: 'num', set: (c, v) => num('First Creation', 0)(c, 'firstCreation', String(v)) },
  ],
  Dispose: [
    nameCol,
    { key: 'recordEntityStatistics', label: 'Record Entity Statistics', width: 140, kind: 'checkbox' },
  ],
  Process: [
    nameCol,
    { key: 'action', label: 'Action', width: 140, kind: 'select', options: ['Delay', 'Seize Delay', 'Seize Delay Release', 'Delay Release'] },
    { key: 'priority', label: 'Priority', width: 90, kind: 'select', options: ['High(1)', 'Medium(2)', 'Low(3)'],
      inactive: c => !String(c.action).startsWith('Seize') },
    { key: 'resources', label: 'Resources', width: 150, kind: 'summary',
      summary: c => ((c.resources as ProcessConfig['resources']) ?? []).map(r => `${r.resourceName} (${r.quantity})`).join(', ') || '—',
      inactive: c => c.action === 'Delay' },
    ...distCols('delay', 'Delay'),
    { key: 'allocation', label: 'Allocation', width: 110, kind: 'select', options: ['Value Added', 'Non-Value Added', 'Transfer', 'Wait', 'Other'] },
  ],
  Decide: [
    nameCol,
    { key: 'type', label: 'Type', width: 140, kind: 'select', options: ['2-Way by Chance', '2-Way by Condition', 'N-Way by Chance', 'N-Way by Condition'],
      // Like the dialog: an N-Way Decide starts with one condition (plus Else).
      set: (c, v) => {
        const t = String(v);
        const outs = (c.outputs as DecideConfig['outputs']) ?? [];
        return { ...c, type: t, outputs: t.startsWith('N-Way') && !outs.length ? [{ label: '1', value: t.includes('Chance') ? '50' : '' }] : outs };
      } },
    { key: 'percentTrue', label: 'Percent True', width: 80, kind: 'num', inactive: c => c.type !== '2-Way by Chance',
      set: (c, v) => {
        const n = Number(v);
        return String(v).trim() !== '' && n >= 0 && n <= 100 ? { ...c, percentTrue: n } : 'Percent True must be between 0 and 100.';
      } },
    { key: 'condition', label: 'Condition', width: 150, kind: 'text', inactive: c => c.type !== '2-Way by Condition' },
    { key: 'outputs', label: 'Conditions', width: 120, kind: 'summary', inactive: c => String(c.type).startsWith('2-Way'),
      summary: c => `${((c.outputs as DecideConfig['outputs']) ?? []).length} condition(s)` },
  ],
  Batch: [
    nameCol,
    { key: 'type', label: 'Type', width: 90, kind: 'select', options: ['Permanent', 'Temporary'] },
    { key: 'batchSize', label: 'Batch Size', width: 80, kind: 'text', set: (c, v) => ({ ...c, batchSize: exprOrNumber(String(v)) }) },
    { key: 'saveCriterion', label: 'Save Criterion', width: 90, kind: 'select', options: ['Last', 'First', 'Sum', 'Product'] },
    { key: 'rule', label: 'Rule', width: 100, kind: 'select', options: ['Any Entity', 'By Attribute'] },
    { key: 'attributeName', label: 'Attribute Name', width: 100, kind: 'text', inactive: c => c.rule !== 'By Attribute' },
    { key: 'representativeEntityType', label: 'Representative Entity Type', width: 140, kind: 'text' },
  ],
  Separate: [
    nameCol,
    { key: 'type', label: 'Type', width: 140, kind: 'select', options: ['Duplicate Original', 'Split Existing Batch'] },
    { key: 'numDuplicates', label: '# of Duplicates', width: 90, kind: 'text', inactive: c => c.type === 'Split Existing Batch',
      set: (c, v) => ({ ...c, numDuplicates: exprOrNumber(String(v)) }) },
    { key: 'memberAttributes', label: 'Member Attributes', width: 200, kind: 'select',
      options: ['Take Attribute Values from Original', 'Take Specific Values'], inactive: c => c.type !== 'Split Existing Batch' },
  ],
  Assign: [
    nameCol,
    { key: 'assignments', label: 'Assignments', width: 280, kind: 'summary',
      summary: c => ((c.assignments as AssignConfig['assignments']) ?? [])
        .map(a => `${a.type === 'Variable' ? a.variableName : a.type === 'Attribute' || a.type === 'Other' ? a.attributeName : a.type} = ${a.value}`)
        .join('; ') || '—' },
  ],
  Record: [
    nameCol,
    { key: 'type', label: 'Type', width: 120, kind: 'select', options: ['Count', 'Time Interval', 'Time Between', 'Expression', 'Entity Statistics'] },
    { key: 'value', label: 'Value', width: 110, kind: 'text', inactive: c => c.type !== 'Count' && c.type !== 'Expression' },
    { key: 'attribute', label: 'Attribute Name', width: 100, kind: 'text', inactive: c => c.type !== 'Time Interval' },
    { key: 'counterName', label: 'Counter Name', width: 100, kind: 'text', inactive: c => c.type !== 'Count' },
    { key: 'tallyName', label: 'Tally Name', width: 100, kind: 'text', inactive: c => !['Time Interval', 'Time Between', 'Expression'].includes(String(c.type)) },
  ],
};

/** Spreadsheet columns of the Advanced Transfer / ReadWrite modules, from their schema. */
function schemaColumns(type: ModuleType): MCol[] {
  const cols: MCol[] = [nameCol];
  for (const f of TRANSFER_SCHEMA[type] ?? []) {
    const inactive = f.visible ? (c: Cfg) => !f.visible!(c) : undefined;
    if (f.kind === 'dist') cols.push(...distCols(f.key, f.label));
    else if (f.kind === 'select') cols.push({ key: f.key, label: f.label, width: 120, kind: 'select', options: f.options, inactive });
    else if (f.kind === 'ref') cols.push({ key: f.key, label: f.label, width: 120, kind: 'select', inactive, options: m => ['', ...refOptions(m, f.ref!)] });
    else if (f.kind === 'series') {
      cols.push({ key: f.key, label: f.label, width: 200, kind: 'summary',
        summary: c => ((c[f.key] as { expression: string }[]) ?? []).map(r => r.expression).join(', ') || '—' });
    } else if (f.kind === 'resources') {
      cols.push({ key: f.key, label: f.label, width: 180, kind: 'summary',
        summary: c => ((c[f.key] as { resourceName: string; quantity: unknown }[]) ?? []).map(r => `${r.resourceName} (${r.quantity})`).join(', ') || '—' });
    } else if (f.kind === 'targets') {
      cols.push({ key: f.key, label: f.label, width: 200, kind: 'summary',
        summary: c => ((c[f.key] as { target: string }[]) ?? []).map(a => a.target).join(', ') || '—' });
    } else if (f.key === 'numberOfCells') {
      cols.push({ key: f.key, label: f.label, width: 80, kind: 'text', inactive, set: (c, v) => ({ ...c, [f.key]: exprOrNumber(String(v)) }) });
    } else cols.push({ key: f.key, label: f.label, width: 120, kind: 'text', inactive });
  }
  return cols;
}

const columnsFor = (type: ModuleTab): MCol[] => BASIC_COLUMNS[type] ?? schemaColumns(type);

export default function ModuleSheet({ type }: { type: ModuleTab }) {
  const model = useModelStore(s => s.model);
  const selected = useModelStore(s => s.selectedNodeIds);
  const setStatus = useUIStore(s => s.setStatusMessage);
  const nodes = model.nodes.filter(n => n.type === type);
  const cols = columnsFor(type);

  const commit = (nodeId: string, cfg: Cfg) => {
    const err = useModelStore.getState().updateNodeConfig(nodeId, cfg as unknown as ModuleConfig);
    if (err) setStatus(err);
  };

  const edit = (nodeId: string, c: Cfg, col: MCol, v: string | boolean) => {
    let next: Cfg | string;
    if (col.set) next = col.set(c, v);
    else if (col.kind === 'num') next = num(col.label)(c, col.key, String(v));
    else next = { ...c, [col.key]: typeof v === 'string' ? v.trim() : v };
    if (typeof next === 'string') { setStatus(next); return; }
    commit(nodeId, next);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div style={{ overflow: 'auto', flex: 1 }} data-testid={`module-sheet-${type}`}>
        <table className="spreadsheet-table">
          <thead>
            <tr>
              <th style={{ width: 24 }}>#</th>
              {cols.map(c => <th key={c.key} style={{ minWidth: c.width }}>{c.label}</th>)}
              <th style={{ width: 22 }} />
            </tr>
          </thead>
          <tbody>
            {nodes.map((n, i) => {
              const c = n.config as unknown as Cfg;
              return (
                <tr key={n.id} onMouseDown={() => useModelStore.getState().setSelection([n.id], [])}>
                  <td className={selected.includes(n.id) ? 'row-header selected' : 'row-header'} style={{ textAlign: 'center' }}>{i + 1}</td>
                  {cols.map(col => {
                    const value = col.get ? col.get(c) : c[col.key];
                    const inactive = col.inactive?.(c) ?? false;
                    const style = inactive ? { background: '#f2f2f2', color: '#999' } : undefined;
                    if (col.kind === 'summary') {
                      return (
                        <td key={col.key} style={style}>
                          <button className="dialog-btn" style={{ fontSize: 10, padding: '0 6px', maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis' }}
                            disabled={inactive} title="Open the module dialog" onClick={() => cmd.openProperties(n.id)}>
                            {col.summary!(c)} …
                          </button>
                        </td>
                      );
                    }
                    if (col.kind === 'select') {
                      const opts = typeof col.options === 'function' ? col.options(model) : col.options ?? [];
                      const v = String(value ?? '');
                      return (
                        <td key={col.key} style={style}>
                          <select value={v} disabled={inactive} aria-label={`${col.label} ${n.config.name}`}
                            onChange={e => edit(n.id, c, col, e.target.value)}
                            style={{ width: '100%', border: 'none', fontSize: 11, background: 'transparent' }}>
                            {(opts.includes(v) ? opts : [v, ...opts]).map(o => <option key={o} value={o}>{o}</option>)}
                          </select>
                        </td>
                      );
                    }
                    if (col.kind === 'checkbox') {
                      return (
                        <td key={col.key} style={{ textAlign: 'center' }}>
                          <input type="checkbox" checked={!!value} aria-label={`${col.label} ${n.config.name}`}
                            onChange={e => edit(n.id, c, col, e.target.checked)} />
                        </td>
                      );
                    }
                    if (inactive) return <td key={col.key} style={style}>{value === undefined ? '' : String(value)}</td>;
                    return (
                      <TextCell key={col.key} testId={`${type}-${i}-${col.key}`}
                        value={value === undefined || value === null ? '' : String(value)}
                        onCommit={text => edit(n.id, c, col, text)} />
                    );
                  })}
                  <td style={{ textAlign: 'center' }}>
                    <button className="row-delete-btn" title={`Delete ${n.config.name}`} aria-label={`Delete ${n.config.name}`}
                      onClick={() => useModelStore.getState().deleteElements([n.id], [])}>✕</button>
                  </td>
                </tr>
              );
            })}
            {nodes.length === 0 && (
              <tr><td colSpan={cols.length + 2} style={{ color: '#888', fontStyle: 'italic' }}>
                No {type} modules. Drag one from the Project Bar onto the flowchart.
              </td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

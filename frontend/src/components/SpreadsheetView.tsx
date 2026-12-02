import { useRef, useState } from 'react';
import { useModelStore, type DataRow } from '../store/modelStore';
import { useUIStore, type DataTab, type SpreadsheetTab } from '../store/uiStore';
import type { ArenaModel } from '../modules/types';
import { findReferences, DATA_KIND_LABEL, type DataKind } from '../modules/references';
import { nextNumberedName } from '../modules/naming';
import { PICTURES } from '../animation/pictureNames';
import DialogBase from './dialogs/DialogBase';
import { TextCell } from './cells';
import ModuleSheet from './ModuleSheet';

// ---------------------------------------------------------------------------
// Arena-style spreadsheet for the data modules. One generic sheet driven by
// column definitions. Cells commit to the model on Enter / Tab / blur (one
// undo step per edited cell); Escape cancels. Rows are deleted with the ✕
// button or the Delete key on a selected row, with a warning when the row is
// still referenced by a module.
// ---------------------------------------------------------------------------

const DATA_TABS: DataTab[] = ['Entity', 'Queue', 'Resource', 'Variable', 'Schedule', 'Set',
  'Sequence', 'Transporter', 'Distance', 'Conveyor', 'Segment', 'File', 'Failure', 'StateSet'];
const isDataTab = (t: SpreadsheetTab): t is DataTab => (DATA_TABS as string[]).includes(t);

const TIME_UNITS = ['Seconds', 'Minutes', 'Hours', 'Days'];

interface ListColumn {
  key: string;
  label: string;
  kind: 'text' | 'number' | 'select';
  options?: string[] | ((model: ArenaModel) => string[]);
  min?: number;
  /** Text column that may be left empty. */
  optional?: boolean;
}

interface Column {
  key: string;
  label: string;
  width: number;
  kind: 'text' | 'name' | 'int' | 'number' | 'numberOrExpr' | 'select' | 'checkbox' | 'list' | 'file';
  min?: number;
  options?: string[] | ((model: ArenaModel) => string[]);
  /** For 'list' columns: columns of the sub-table edited in a dialog. */
  listColumns?: ListColumn[];
  newListRow?: () => Record<string, string | number>;
}

interface SheetDef {
  kind: DataKind;
  columns: Column[];
  newRow: (name: string) => DataRow;
}

const SHEETS: Record<DataTab, SheetDef> = {
  Entity: {
    kind: 'entities',
    columns: [
      { key: 'name', label: 'Name', width: 140, kind: 'name' },
      { key: 'initialPicture', label: 'Initial Picture', width: 110, kind: 'select', options: [...PICTURES] },
      { key: 'costPerHour', label: 'Holding Cost / Hour', width: 120, kind: 'number', min: 0 },
    ],
    newRow: name => ({ name, picture: 'Person', initialPicture: 'Person', costPerHour: 0 }),
  },
  Queue: {
    kind: 'queues',
    columns: [
      { key: 'name', label: 'Name', width: 150, kind: 'name' },
      { key: 'type', label: 'Type', width: 170, kind: 'select', options: ['FIFO', 'LIFO', 'Lowest Attribute Value', 'Highest Attribute Value', 'Cyclical'] },
      { key: 'attributeName', label: 'Attribute Name', width: 110, kind: 'text' },
      { key: 'shared', label: 'Shared', width: 60, kind: 'checkbox' },
    ],
    newRow: name => ({ name, type: 'FIFO', shared: false }),
  },
  Resource: {
    kind: 'resources',
    columns: [
      { key: 'name', label: 'Name', width: 130, kind: 'name' },
      { key: 'type', label: 'Type', width: 140, kind: 'select', options: ['Fixed Capacity', 'Based on Schedule', 'Infinite Capacity'] },
      { key: 'capacity', label: 'Capacity', width: 70, kind: 'int', min: 1 },
      { key: 'scheduleName', label: 'Schedule Name', width: 110, kind: 'select', options: m => ['', ...m.dataModules.schedules.map(s => s.name)] },
      { key: 'costPerBusy', label: 'Busy / Hour', width: 80, kind: 'number', min: 0 },
      { key: 'costPerHour', label: 'Idle / Hour', width: 80, kind: 'number', min: 0 },
      { key: 'costPerUse', label: 'Per Use', width: 70, kind: 'number', min: 0 },
      { key: 'stateSet', label: 'StateSet Name', width: 110, kind: 'select', options: m => ['', ...m.dataModules.stateSets.map(s => s.name)] },
      {
        key: 'failures', label: 'Failures', width: 90, kind: 'list',
        listColumns: [
          { key: 'failureName', label: 'Failure Name', kind: 'text' },
          { key: 'rule', label: 'Failure Rule', kind: 'select', options: ['Ignore', 'Wait'] },
        ],
        newListRow: () => ({ failureName: '', rule: 'Ignore' }),
      },
    ],
    newRow: name => ({ name, type: 'Fixed Capacity', capacity: 1, costPerBusy: 0, costPerHour: 0, costPerUse: 0 }),
  },
  Variable: {
    kind: 'variables',
    columns: [
      { key: 'name', label: 'Name', width: 150, kind: 'name' },
      { key: 'rows', label: 'Rows', width: 60, kind: 'int', min: 1 },
      { key: 'columns', label: 'Columns', width: 60, kind: 'int', min: 1 },
      { key: 'initialValue', label: 'Initial Values', width: 120, kind: 'numberOrExpr' },
      { key: 'reportStatistics', label: 'Report Statistics', width: 70, kind: 'checkbox' },
    ],
    newRow: name => ({ name, initialValue: 0 }),
  },
  Schedule: {
    kind: 'schedules',
    columns: [
      { key: 'name', label: 'Name', width: 140, kind: 'name' },
      { key: 'type', label: 'Type', width: 90, kind: 'select', options: ['Capacity', 'Arrival', 'Other'] },
      { key: 'timeUnits', label: 'Time Units', width: 80, kind: 'select', options: TIME_UNITS },
      {
        key: 'durations', label: 'Durations', width: 110, kind: 'list',
        listColumns: [
          { key: 'value', label: 'Value', kind: 'number', min: 0 },
          { key: 'duration', label: 'Duration', kind: 'number', min: 0 },
        ],
        newListRow: () => ({ value: 1, duration: 1 }),
      },
    ],
    newRow: name => ({ name, type: 'Capacity', timeUnits: 'Hours', durations: [] }),
  },
  Set: {
    kind: 'sets',
    columns: [
      { key: 'name', label: 'Name', width: 140, kind: 'name' },
      { key: 'type', label: 'Type', width: 90, kind: 'select', options: ['Resource', 'Queue', 'Entity', 'Other'] },
      {
        key: 'members', label: 'Members', width: 110, kind: 'list',
        listColumns: [{ key: 'name', label: 'Name', kind: 'text' }],
        newListRow: () => ({ name: '' }),
      },
    ],
    newRow: name => ({ name, type: 'Resource', members: [] }),
  },
  Sequence: {
    kind: 'sequences',
    columns: [
      { key: 'name', label: 'Name', width: 140, kind: 'name' },
      {
        key: 'steps', label: 'Steps', width: 110, kind: 'list',
        listColumns: [
          { key: 'station', label: 'Station Name', kind: 'text' },
          { key: 'assignments', label: 'Assignments (name = value; ...)', kind: 'text', optional: true },
        ],
        newListRow: () => ({ station: '', assignments: '' }),
      },
    ],
    newRow: name => ({ name, steps: [] }),
  },
  Transporter: {
    kind: 'transporters',
    columns: [
      { key: 'name', label: 'Name', width: 120, kind: 'name' },
      { key: 'units', label: 'Number of Units', width: 90, kind: 'int', min: 1 },
      { key: 'velocity', label: 'Velocity', width: 70, kind: 'number', min: 0.000001 },
      { key: 'timeUnits', label: 'Per', width: 80, kind: 'select', options: TIME_UNITS },
      { key: 'distanceSet', label: 'Distance Set', width: 110, kind: 'select', options: m => ['', ...m.dataModules.distances.map(d => d.name)] },
      { key: 'initialStation', label: 'Initial Position (Station)', width: 140, kind: 'text' },
    ],
    newRow: name => ({ name, units: 1, velocity: 60, timeUnits: 'Minutes', distanceSet: '', initialStation: '' }),
  },
  Distance: {
    kind: 'distances',
    columns: [
      { key: 'name', label: 'Name', width: 140, kind: 'name' },
      {
        key: 'entries', label: 'Station Pairs', width: 110, kind: 'list',
        listColumns: [
          { key: 'from', label: 'Beginning Station', kind: 'text' },
          { key: 'to', label: 'Ending Station', kind: 'text' },
          { key: 'distance', label: 'Distance', kind: 'number', min: 0 },
        ],
        newListRow: () => ({ from: '', to: '', distance: 0 }),
      },
    ],
    newRow: name => ({ name, entries: [] }),
  },
  Conveyor: {
    kind: 'conveyors',
    columns: [
      { key: 'name', label: 'Name', width: 120, kind: 'name' },
      { key: 'segmentSet', label: 'Segment Name', width: 110, kind: 'select', options: m => ['', ...m.dataModules.segments.map(x => x.name)] },
      { key: 'type', label: 'Type', width: 120, kind: 'select', options: ['Non-Accumulating', 'Accumulating'] },
      { key: 'velocity', label: 'Velocity', width: 70, kind: 'number', min: 0.000001 },
      { key: 'timeUnits', label: 'Per', width: 80, kind: 'select', options: TIME_UNITS },
      { key: 'cellSize', label: 'Cell Size', width: 70, kind: 'number', min: 0.000001 },
      { key: 'initialStatus', label: 'Initial Status', width: 90, kind: 'select', options: ['Active', 'Inactive'] },
    ],
    newRow: name => ({ name, segmentSet: '', velocity: 1, timeUnits: 'Minutes', cellSize: 1, type: 'Non-Accumulating', initialStatus: 'Active' }),
  },
  Segment: {
    kind: 'segments',
    columns: [
      { key: 'name', label: 'Name', width: 140, kind: 'name' },
      { key: 'beginningStation', label: 'Beginning Station', width: 130, kind: 'text' },
      {
        key: 'entries', label: 'Segments', width: 110, kind: 'list',
        listColumns: [
          { key: 'nextStation', label: 'Next Station', kind: 'text' },
          { key: 'length', label: 'Length', kind: 'number', min: 0.000001 },
        ],
        newListRow: () => ({ nextStation: '', length: 10 }),
      },
    ],
    newRow: name => ({ name, beginningStation: '', entries: [] }),
  },
  Failure: {
    kind: 'failures',
    columns: [
      { key: 'name', label: 'Name', width: 120, kind: 'name' },
      { key: 'type', label: 'Type', width: 70, kind: 'select', options: ['Time', 'Count'] },
      { key: 'count', label: 'Count', width: 70, kind: 'text' },
      { key: 'upTime', label: 'Up Time', width: 100, kind: 'text' },
      { key: 'upTimeUnits', label: 'Up Time Units', width: 90, kind: 'select', options: TIME_UNITS },
      { key: 'downTime', label: 'Down Time', width: 100, kind: 'text' },
      { key: 'downTimeUnits', label: 'Down Time Units', width: 90, kind: 'select', options: TIME_UNITS },
    ],
    newRow: name => ({ name, type: 'Time', count: '', upTime: 'EXPO(60)', upTimeUnits: 'Minutes', downTime: 'UNIF(5, 15)', downTimeUnits: 'Minutes' }),
  },
  StateSet: {
    kind: 'stateSets',
    columns: [
      { key: 'name', label: 'Name', width: 140, kind: 'name' },
      {
        key: 'states', label: 'States', width: 110, kind: 'list',
        listColumns: [
          { key: 'state', label: 'State Name', kind: 'text' },
          { key: 'autoState', label: 'AutoState or Failure', kind: 'select', optional: true,
            options: m => ['', 'Idle', 'Busy', 'Failed', 'Inactive', ...m.dataModules.failures.map(f => f.name)] },
        ],
        newListRow: () => ({ state: '', autoState: '' }),
      },
    ],
    newRow: name => ({ name, states: [] }),
  },
  File: {
    kind: 'files',
    columns: [
      { key: 'name', label: 'Name', width: 120, kind: 'name' },
      { key: 'content', label: 'Contents', width: 200, kind: 'file' },
      { key: 'delimiter', label: 'Structure', width: 90, kind: 'select', options: ['Comma', 'Whitespace'] },
      { key: 'skipHeader', label: 'Skip Header', width: 70, kind: 'checkbox' },
      { key: 'endOfFile', label: 'End of File Action', width: 110, kind: 'select', options: ['Dispose', 'Rewind', 'Error', 'Ignore'] },
    ],
    newRow: name => ({ name, content: '', delimiter: 'Comma', skipHeader: false, endOfFile: 'Dispose' }),
  },
};

const MAX_FILE_BYTES = 1_000_000;

type RowRecord = Record<string, unknown>;

/** Parses and validates a typed cell value. Returns an error message or the value. */
function parseCell(col: Column, text: string, rows: RowRecord[], rowIndex: number): { value?: unknown; error?: string } {
  const t = text.trim();
  switch (col.kind) {
    case 'name': {
      if (!t) return { error: 'Name cannot be empty.' };
      if (rows.some((r, i) => i !== rowIndex && r.name === t)) return { error: `The name "${t}" is already used.` };
      return { value: t };
    }
    case 'int': {
      if (t === '' && col.key !== 'capacity') return { value: undefined };
      const n = Number(t);
      if (!Number.isInteger(n) || n < (col.min ?? -Infinity)) return { error: `${col.label} must be a whole number${col.min !== undefined ? ` ≥ ${col.min}` : ''}.` };
      return { value: n };
    }
    case 'number': {
      const n = Number(t);
      if (t === '' || !Number.isFinite(n) || n < (col.min ?? -Infinity)) return { error: `${col.label} must be a number${col.min !== undefined ? ` ≥ ${col.min}` : ''}.` };
      return { value: n };
    }
    case 'numberOrExpr': {
      if (!t) return { error: `${col.label} cannot be empty.` };
      const n = Number(t);
      return { value: Number.isFinite(n) ? n : t };
    }
    default:
      return { value: text };
  }
}

function ListEditorDialog({ title, columns, rows, newRow, onSave, onClose }: {
  title: string;
  columns: ListColumn[];
  rows: Record<string, string | number>[];
  newRow: () => Record<string, string | number>;
  onSave: (rows: Record<string, string | number>[]) => void;
  onClose: () => void;
}) {
  const model = useModelStore(s => s.model);
  const optionsOf = (c: ListColumn) => (typeof c.options === 'function' ? c.options(model) : c.options ?? []);
  const [local, setLocal] = useState(() => rows.map(r => Object.fromEntries(columns.map(c => [c.key, String(r[c.key] ?? '')]))));
  const [error, setError] = useState<string | null>(null);

  const handleOk = () => {
    const out: Record<string, string | number>[] = [];
    for (let i = 0; i < local.length; i++) {
      const row: Record<string, string | number> = {};
      for (const c of columns) {
        const t = (local[i][c.key] || (c.kind === 'select' ? optionsOf(c)[0] ?? '' : '')).trim();
        if (c.kind === 'number') {
          const n = Number(t);
          if (t === '' || !Number.isFinite(n) || n < (c.min ?? -Infinity)) { setError(`Row ${i + 1}: ${c.label} must be a number${c.min !== undefined ? ` ≥ ${c.min}` : ''}.`); return; }
          row[c.key] = n;
        } else {
          if (!t && !c.optional) { setError(`Row ${i + 1}: ${c.label} cannot be empty.`); return; }
          row[c.key] = t;
        }
      }
      out.push(row);
    }
    onSave(out);
    onClose();
  };

  return (
    <DialogBase title={title} onClose={onClose} onOk={handleOk} width={360}>
      <table className="spreadsheet-table" style={{ marginBottom: 6 }}>
        <thead>
          <tr>
            <th style={{ width: 24 }}>#</th>
            {columns.map(c => <th key={c.key}>{c.label}</th>)}
            <th style={{ width: 22 }} />
          </tr>
        </thead>
        <tbody>
          {local.map((r, i) => (
            <tr key={i}>
              <td style={{ color: '#888', textAlign: 'center' }}>{i + 1}</td>
              {columns.map(c => (
                <td key={c.key}>
                  {c.kind === 'select' ? (
                    <select
                      value={r[c.key] || optionsOf(c)[0]}
                      aria-label={`${c.label} ${i + 1}`}
                      onChange={e => setLocal(local.map((x, j) => j === i ? { ...x, [c.key]: e.target.value } : x))}
                      style={{ width: '100%', border: 'none', fontSize: 11 }}
                    >
                      {optionsOf(c).map(o => <option key={o} value={o}>{o || '(set by Seize)'}</option>)}
                    </select>
                  ) : (
                    <input
                      value={r[c.key]}
                      aria-label={`${c.label} ${i + 1}`}
                      onChange={e => setLocal(local.map((x, j) => j === i ? { ...x, [c.key]: e.target.value } : x))}
                      style={{ width: '100%', border: 'none', fontSize: 11 }}
                    />
                  )}
                </td>
              ))}
              <td>
                <button className="row-delete-btn" title="Delete row" onClick={() => setLocal(local.filter((_, j) => j !== i))}>✕</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <button className="dialog-btn" style={{ fontSize: 10 }}
        onClick={() => { const n = newRow(); setLocal([...local, Object.fromEntries(columns.map(c => [c.key, String(n[c.key] ?? '')]))]); }}>
        + Add Row
      </button>
      {error && <div style={{ color: '#c00', fontSize: 11, marginTop: 6 }}>{error}</div>}
    </DialogBase>
  );
}

function DataSheet({ tab }: { tab: DataTab }) {
  const def = SHEETS[tab];
  const model = useModelStore(s => s.model);
  const rows = model.dataModules[def.kind] as unknown as RowRecord[];
  const store = useModelStore.getState;
  const setStatus = useUIStore(s => s.setStatusMessage);
  const showMessageBox = useUIStore(s => s.showMessageBox);
  const [selectedRowState, setSelectedRow] = useState<number | null>(null);
  // Clamp after rows are deleted (e.g. by undo) without an extra render pass.
  const selectedRow = selectedRowState !== null && selectedRowState < rows.length ? selectedRowState : null;
  const [listEdit, setListEdit] = useState<{ row: number; col: Column } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const commitCell = (rowIndex: number, col: Column, raw: unknown) => {
    const row = rows[rowIndex];
    let value = raw;
    if (typeof raw === 'string' && ['name', 'int', 'number', 'numberOrExpr'].includes(col.kind)) {
      const parsed = parseCell(col, raw, rows, rowIndex);
      if (parsed.error) { setStatus(parsed.error); return; }
      value = parsed.value;
    }
    if (row[col.key] === value) return;
    const next: RowRecord = { ...row };
    if (value === undefined) delete next[col.key]; else next[col.key] = value;
    store().updateDataRow(def.kind, rowIndex, next as unknown as DataRow);
  };

  const addRow = () => {
    const name = nextNumberedName(DATA_KIND_LABEL[def.kind], rows.map(r => String(r.name)));
    store().addDataRow(def.kind, def.newRow(name));
    setSelectedRow(rows.length);
  };

  const deleteRow = async (index: number) => {
    const row = rows[index];
    if (!row) return;
    const refs = findReferences(store().model, def.kind, String(row.name));
    if (refs.length) {
      const answer = await showMessageBox({
        title: 'Delete',
        message: `${DATA_KIND_LABEL[def.kind]} "${row.name}" is used by:\n• ${refs.join('\n• ')}\n\nDelete it anyway?`,
        buttons: ['Delete', 'Cancel'],
        icon: 'warning',
      });
      if (answer !== 'Delete') return;
    }
    store().deleteDataRow(def.kind, index);
    setStatus(`Deleted ${DATA_KIND_LABEL[def.kind]} "${row.name}".`);
    containerRef.current?.focus();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).tagName === 'INPUT' || (e.target as HTMLElement).tagName === 'SELECT') return;
    if ((e.key === 'Delete' || e.key === 'Backspace') && selectedRow !== null) {
      // Keep the canvas shortcut from also deleting the flowchart selection.
      e.preventDefault();
      e.stopPropagation();
      deleteRow(selectedRow);
    }
    if (e.key === 'ArrowDown' && selectedRow !== null) { e.preventDefault(); setSelectedRow(Math.min(rows.length - 1, selectedRow + 1)); }
    if (e.key === 'ArrowUp' && selectedRow !== null) { e.preventDefault(); setSelectedRow(Math.max(0, selectedRow - 1)); }
  };

  const renderCell = (row: RowRecord, i: number, col: Column) => {
    const v = row[col.key];
    switch (col.kind) {
      case 'select': {
        const opts = typeof col.options === 'function' ? col.options(model) : col.options ?? [];
        const value = String(v ?? '');
        const all = opts.includes(value) ? opts : [value, ...opts];
        return (
          <td key={col.key}>
            <select
              value={value}
              aria-label={`${col.label} ${i + 1}`}
              onChange={e => commitCell(i, col, e.target.value === '' && col.key === 'scheduleName' ? undefined : e.target.value)}
              style={{ width: '100%', border: 'none', fontSize: 11, background: 'transparent' }}
            >
              {all.map(o => <option key={o} value={o}>{o}</option>)}
            </select>
          </td>
        );
      }
      case 'checkbox':
        return (
          <td key={col.key} style={{ textAlign: 'center' }}>
            <input type="checkbox" checked={!!v} aria-label={`${col.label} ${i + 1}`} onChange={e => commitCell(i, col, e.target.checked)} />
          </td>
        );
      case 'file': {
        const text = String(v ?? '');
        const lines = text ? text.split(/\r?\n/).filter(l => l.trim()).length : 0;
        const fileName = String(row.fileName ?? '');
        return (
          <td key={col.key}>
            <label className="dialog-btn" style={{ fontSize: 10, padding: '0 6px', cursor: 'pointer', display: 'inline-block' }}>
              Load…
              <input type="file" accept=".csv,.txt,.dat" aria-label={`Load file for ${row.name}`} style={{ display: 'none' }}
                onChange={async e => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (!f) return;
                  if (f.size > MAX_FILE_BYTES) { setStatus(`"${f.name}" is larger than 1 MB.`); return; }
                  const content = await f.text();
                  store().updateDataRow(def.kind, i, { ...row, content, fileName: f.name } as unknown as DataRow);
                  setStatus(`Loaded "${f.name}" (${content.split(/\r?\n/).filter(l => l.trim()).length} lines) into ${row.name}.`);
                }} />
            </label>
            <span style={{ marginLeft: 6, color: '#444' }}>{lines ? `${fileName || 'data'} — ${lines} lines` : 'empty'}</span>
          </td>
        );
      }
      case 'list': {
        const n = Array.isArray(v) ? v.length : 0;
        return (
          <td key={col.key}>
            <button className="dialog-btn" style={{ fontSize: 10, padding: '0 6px' }} onClick={() => setListEdit({ row: i, col })}>
              {n} row{n === 1 ? '' : 's'}…
            </button>
          </td>
        );
      }
      default:
        return (
          <TextCell
            key={col.key}
            testId={`${def.kind}-${i}-${col.key}`}
            value={v === undefined || v === null ? '' : String(v)}
            onCommit={text => commitCell(i, col, text)}
          />
        );
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div
        ref={containerRef}
        tabIndex={0}
        onKeyDown={onKeyDown}
        data-testid={`sheet-${def.kind}`}
        style={{ overflowY: 'auto', flex: 1, outline: 'none' }}
      >
        <table className="spreadsheet-table">
          <thead>
            <tr>
              <th style={{ width: 24 }}>#</th>
              {def.columns.map(c => <th key={c.key} style={{ minWidth: c.width }}>{c.label}</th>)}
              <th style={{ width: 22 }} title="Delete row" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i} onMouseDown={() => setSelectedRow(i)}>
                <td
                  className={selectedRow === i ? 'row-header selected' : 'row-header'}
                  style={{ textAlign: 'center', cursor: 'pointer' }}
                  onClick={() => containerRef.current?.focus()}
                >{i + 1}</td>
                {def.columns.map(col => renderCell(row, i, col))}
                <td style={{ textAlign: 'center' }}>
                  <button className="row-delete-btn" title={`Delete ${row.name}`} aria-label={`Delete ${row.name}`} onClick={() => deleteRow(i)}>✕</button>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr><td colSpan={def.columns.length + 2} style={{ color: '#888', fontStyle: 'italic' }}>
                No {DATA_KIND_LABEL[def.kind].toLowerCase()} rows. Click "+ Add Row" to add one.
              </td></tr>
            )}
          </tbody>
        </table>
      </div>
      <div style={{ padding: '2px 4px', borderTop: '1px solid #ccc', background: 'var(--chrome-bg)' }}>
        <button className="dialog-btn" onClick={addRow} style={{ fontSize: 10, padding: '1px 8px' }}>+ Add Row</button>
      </div>
      {listEdit && rows[listEdit.row] && (
        <ListEditorDialog
          title={`${listEdit.col.label} — ${rows[listEdit.row].name}`}
          columns={listEdit.col.listColumns!}
          rows={(rows[listEdit.row][listEdit.col.key] as Record<string, string | number>[]) ?? []}
          newRow={listEdit.col.newListRow!}
          onSave={list => commitCell(listEdit.row, listEdit.col, list)}
          onClose={() => setListEdit(null)}
        />
      )}
    </div>
  );
}

export default function SpreadsheetView() {
  const tab = useUIStore(s => s.activeSpreadsheetTab);
  const setTab = useUIStore(s => s.setActiveSpreadsheetTab);
  // Arena shows the spreadsheet of the module type last selected, next to the data modules.
  const moduleTab = isDataTab(tab) ? null : tab;
  const tabs: SpreadsheetTab[] = [...(moduleTab ? [moduleTab] : []), ...DATA_TABS];

  return (
    <div style={{
      width: '100%', height: '100%',
      display: 'flex', flexDirection: 'column',
      background: 'var(--chrome-bg)',
      borderTop: '2px solid var(--chrome-border)',
    }}>
      <div role="tablist" style={{ display: 'flex', borderBottom: '1px solid var(--chrome-border)', background: 'var(--chrome-bg)', flexShrink: 0, overflowX: 'auto', whiteSpace: 'nowrap' }}>
        {tabs.map(t => (
          <div
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            style={{
              padding: '2px 8px',
              fontSize: 11,
              cursor: 'pointer',
              flexShrink: 0,
              borderRight: '1px solid var(--chrome-border)',
              background: tab === t ? 'white' : 'var(--chrome-bg)',
              borderBottom: tab === t ? '1px solid white' : 'none',
              marginBottom: tab === t ? -1 : 0,
              fontWeight: tab === t ? 'bold' : 'normal',
              fontStyle: isDataTab(t) ? 'normal' : 'italic',
            }}
          >
            {t}
          </div>
        ))}
      </div>
      <div style={{ flex: 1, overflow: 'hidden' }}>
        {isDataTab(tab) ? <DataSheet tab={tab} key={tab} /> : <ModuleSheet type={tab} key={tab} />}
      </div>
    </div>
  );
}

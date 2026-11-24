import { useState } from 'react';
import { useModelStore } from '../store/modelStore';
import { useUIStore, type SpreadsheetTab } from '../store/uiStore';
import type {
  EntityData, ResourceData, QueueData, VariableData
} from '../modules/types';

const TABS: SpreadsheetTab[] = ['Entity', 'Queue', 'Resource', 'Variable', 'Schedule', 'Set'];

// --- Entity Spreadsheet ---
function EntitySheet() {
  const store = useModelStore();
  const entities = store.model.dataModules.entities;
  const [editingCell, setEditingCell] = useState<{ row: number; col: string } | null>(null);

  const handleEdit = (row: number, col: keyof EntityData, value: string) => {
    const updated = { ...entities[row], [col]: value };
    store.updateEntity(row, updated);
  };

  const addRow = () => {
    const n = entities.length + 1;
    store.addEntity({ name: `Entity ${n}`, picture: 'Person', initialPicture: 'Person' });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div style={{ overflowY: 'auto', flex: 1 }}>
        <table className="spreadsheet-table">
          <thead>
            <tr>
              <th style={{ width: 20 }}>#</th>
              <th style={{ minWidth: 120 }}>Name</th>
              <th style={{ minWidth: 100 }}>Picture</th>
              <th style={{ minWidth: 100 }}>Initial Picture</th>
            </tr>
          </thead>
          <tbody>
            {entities.map((e, i) => (
              <tr key={i}>
                <td style={{ color: '#888', textAlign: 'center' }}>{i + 1}</td>
                <EditableCell value={e.name} editing={editingCell?.row === i && editingCell?.col === 'name'}
                  onEdit={() => setEditingCell({ row: i, col: 'name' })}
                  onChange={v => handleEdit(i, 'name', v)}
                  onBlur={() => setEditingCell(null)} />
                <EditableCell value={e.picture} editing={editingCell?.row === i && editingCell?.col === 'picture'}
                  onEdit={() => setEditingCell({ row: i, col: 'picture' })}
                  onChange={v => handleEdit(i, 'picture', v)}
                  onBlur={() => setEditingCell(null)} />
                <EditableCell value={e.initialPicture} editing={editingCell?.row === i && editingCell?.col === 'initialPicture'}
                  onEdit={() => setEditingCell({ row: i, col: 'initialPicture' })}
                  onChange={v => handleEdit(i, 'initialPicture', v)}
                  onBlur={() => setEditingCell(null)} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ padding: '2px 4px', borderTop: '1px solid #ccc', background: 'var(--chrome-bg)' }}>
        <button className="dialog-btn" onClick={addRow} style={{ fontSize: 10, padding: '1px 8px' }}>+ Add Row</button>
      </div>
    </div>
  );
}

// --- Resource Spreadsheet ---
function ResourceSheet() {
  const store = useModelStore();
  const resources = store.model.dataModules.resources;
  const [editingCell, setEditingCell] = useState<{ row: number; col: string } | null>(null);

  const handleEdit = (row: number, col: keyof ResourceData, value: string | number) => {
    const updated = { ...resources[row], [col]: value };
    store.updateResource(row, updated);
  };

  const addRow = () => {
    const n = resources.length + 1;
    store.addResource({ name: `Resource ${n}`, type: 'Fixed Capacity', capacity: 1, costPerBusy: 0, costPerHour: 0, costPerUse: 0 });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div style={{ overflowY: 'auto', flex: 1 }}>
        <table className="spreadsheet-table">
          <thead>
            <tr>
              <th style={{ width: 20 }}>#</th>
              <th style={{ minWidth: 120 }}>Name</th>
              <th style={{ minWidth: 130 }}>Type</th>
              <th style={{ minWidth: 70 }}>Capacity</th>
              <th style={{ minWidth: 100 }}>Cost/Busy Hour</th>
              <th style={{ minWidth: 100 }}>Cost/Hour</th>
              <th style={{ minWidth: 100 }}>Cost/Use</th>
            </tr>
          </thead>
          <tbody>
            {resources.map((r, i) => (
              <tr key={i}>
                <td style={{ color: '#888', textAlign: 'center' }}>{i + 1}</td>
                <EditableCell value={r.name} editing={editingCell?.row === i && editingCell?.col === 'name'}
                  onEdit={() => setEditingCell({ row: i, col: 'name' })}
                  onChange={v => handleEdit(i, 'name', v)}
                  onBlur={() => setEditingCell(null)} />
                <SelectCell value={r.type}
                  options={['Fixed Capacity', 'Based on Schedule', 'Infinite Capacity']}
                  onChange={v => handleEdit(i, 'type', v as ResourceData['type'])} />
                <EditableCell value={String(r.capacity)} editing={editingCell?.row === i && editingCell?.col === 'capacity'}
                  onEdit={() => setEditingCell({ row: i, col: 'capacity' })}
                  onChange={v => handleEdit(i, 'capacity', Number(v) || 1)}
                  onBlur={() => setEditingCell(null)} />
                <EditableCell value={String(r.costPerBusy)} editing={editingCell?.row === i && editingCell?.col === 'costPerBusy'}
                  onEdit={() => setEditingCell({ row: i, col: 'costPerBusy' })}
                  onChange={v => handleEdit(i, 'costPerBusy', Number(v) || 0)}
                  onBlur={() => setEditingCell(null)} />
                <EditableCell value={String(r.costPerHour)} editing={editingCell?.row === i && editingCell?.col === 'costPerHour'}
                  onEdit={() => setEditingCell({ row: i, col: 'costPerHour' })}
                  onChange={v => handleEdit(i, 'costPerHour', Number(v) || 0)}
                  onBlur={() => setEditingCell(null)} />
                <EditableCell value={String(r.costPerUse)} editing={editingCell?.row === i && editingCell?.col === 'costPerUse'}
                  onEdit={() => setEditingCell({ row: i, col: 'costPerUse' })}
                  onChange={v => handleEdit(i, 'costPerUse', Number(v) || 0)}
                  onBlur={() => setEditingCell(null)} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ padding: '2px 4px', borderTop: '1px solid #ccc', background: 'var(--chrome-bg)' }}>
        <button className="dialog-btn" onClick={addRow} style={{ fontSize: 10, padding: '1px 8px' }}>+ Add Row</button>
      </div>
    </div>
  );
}

// --- Queue Spreadsheet ---
function QueueSheet() {
  const store = useModelStore();
  const queues = store.model.dataModules.queues;
  const [editingCell, setEditingCell] = useState<{ row: number; col: string } | null>(null);

  const handleEdit = (row: number, col: keyof QueueData, value: string | boolean) => {
    const updated = { ...queues[row], [col]: value };
    store.updateQueue(row, updated);
  };

  const addRow = () => {
    const n = queues.length + 1;
    store.addQueue({ name: `Queue ${n}`, type: 'FIFO', shared: false });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div style={{ overflowY: 'auto', flex: 1 }}>
        <table className="spreadsheet-table">
          <thead>
            <tr>
              <th style={{ width: 20 }}>#</th>
              <th style={{ minWidth: 150 }}>Name</th>
              <th style={{ minWidth: 180 }}>Type</th>
              <th style={{ minWidth: 70 }}>Shared</th>
            </tr>
          </thead>
          <tbody>
            {queues.map((q, i) => (
              <tr key={i}>
                <td style={{ color: '#888', textAlign: 'center' }}>{i + 1}</td>
                <EditableCell value={q.name} editing={editingCell?.row === i && editingCell?.col === 'name'}
                  onEdit={() => setEditingCell({ row: i, col: 'name' })}
                  onChange={v => handleEdit(i, 'name', v)}
                  onBlur={() => setEditingCell(null)} />
                <SelectCell value={q.type}
                  options={['FIFO', 'LIFO', 'Lowest Attribute Value', 'Highest Attribute Value', 'Cyclical']}
                  onChange={v => handleEdit(i, 'type', v as QueueData['type'])} />
                <td>
                  <input type="checkbox" checked={q.shared}
                    onChange={e => handleEdit(i, 'shared', e.target.checked)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ padding: '2px 4px', borderTop: '1px solid #ccc', background: 'var(--chrome-bg)' }}>
        <button className="dialog-btn" onClick={addRow} style={{ fontSize: 10, padding: '1px 8px' }}>+ Add Row</button>
      </div>
    </div>
  );
}

// --- Variable Spreadsheet ---
function VariableSheet() {
  const store = useModelStore();
  const variables = store.model.dataModules.variables;
  const [editingCell, setEditingCell] = useState<{ row: number; col: string } | null>(null);

  const handleEdit = (row: number, col: keyof VariableData, value: string | number) => {
    const updated = { ...variables[row], [col]: value };
    store.updateVariable(row, updated);
  };

  const addRow = () => {
    const n = variables.length + 1;
    store.addVariable({ name: `Variable ${n}`, initialValue: 0 });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div style={{ overflowY: 'auto', flex: 1 }}>
        <table className="spreadsheet-table">
          <thead>
            <tr>
              <th style={{ width: 20 }}>#</th>
              <th style={{ minWidth: 150 }}>Name</th>
              <th style={{ minWidth: 120 }}>Initial Value</th>
              <th style={{ minWidth: 60 }}>Rows</th>
              <th style={{ minWidth: 60 }}>Columns</th>
            </tr>
          </thead>
          <tbody>
            {variables.map((v, i) => (
              <tr key={i}>
                <td style={{ color: '#888', textAlign: 'center' }}>{i + 1}</td>
                <EditableCell value={v.name} editing={editingCell?.row === i && editingCell?.col === 'name'}
                  onEdit={() => setEditingCell({ row: i, col: 'name' })}
                  onChange={val => handleEdit(i, 'name', val)}
                  onBlur={() => setEditingCell(null)} />
                <EditableCell value={String(v.initialValue)} editing={editingCell?.row === i && editingCell?.col === 'initialValue'}
                  onEdit={() => setEditingCell({ row: i, col: 'initialValue' })}
                  onChange={val => handleEdit(i, 'initialValue', isNaN(Number(val)) ? val : Number(val))}
                  onBlur={() => setEditingCell(null)} />
                <EditableCell value={String(v.rows ?? 1)} editing={editingCell?.row === i && editingCell?.col === 'rows'}
                  onEdit={() => setEditingCell({ row: i, col: 'rows' })}
                  onChange={val => handleEdit(i, 'rows', Number(val) || 1)}
                  onBlur={() => setEditingCell(null)} />
                <EditableCell value={String(v.columns ?? 1)} editing={editingCell?.row === i && editingCell?.col === 'columns'}
                  onEdit={() => setEditingCell({ row: i, col: 'columns' })}
                  onChange={val => handleEdit(i, 'columns', Number(val) || 1)}
                  onBlur={() => setEditingCell(null)} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ padding: '2px 4px', borderTop: '1px solid #ccc', background: 'var(--chrome-bg)' }}>
        <button className="dialog-btn" onClick={addRow} style={{ fontSize: 10, padding: '1px 8px' }}>+ Add Row</button>
      </div>
    </div>
  );
}

// --- Reusable cell components ---
interface EditableCellProps {
  value: string;
  editing: boolean;
  onEdit: () => void;
  onChange: (v: string) => void;
  onBlur: () => void;
}

function EditableCell({ value, editing, onEdit, onChange, onBlur }: EditableCellProps) {
  if (editing) {
    return (
      <td>
        <input
          autoFocus
          value={value}
          onChange={e => onChange(e.target.value)}
          onBlur={onBlur}
          onKeyDown={e => { if (e.key === 'Enter' || e.key === 'Escape') onBlur(); }}
          style={{ width: '100%', border: 'none', outline: '1px solid #0078d4', fontSize: 11, padding: '0 2px', background: 'white' }}
        />
      </td>
    );
  }
  return (
    <td onDoubleClick={onEdit} style={{ cursor: 'text' }}>
      {value}
    </td>
  );
}

function SelectCell({ value, options, onChange }: { value: string; options: string[]; onChange: (v: string) => void }) {
  return (
    <td>
      <select
        value={value}
        onChange={e => onChange(e.target.value)}
        style={{ width: '100%', border: 'none', fontSize: 11, background: 'transparent' }}
      >
        {options.map(o => <option key={o} value={o}>{o}</option>)}
      </select>
    </td>
  );
}

// --- Placeholder sheets ---
function ScheduleSheet() {
  const store = useModelStore();
  const schedules = store.model.dataModules.schedules;
  const addRow = () => {
    const n = schedules.length + 1;
    store.addSchedule({ name: `Schedule ${n}`, type: 'Capacity', timeUnits: 'Hours', durations: [] });
  };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div style={{ overflowY: 'auto', flex: 1 }}>
        <table className="spreadsheet-table">
          <thead><tr><th>#</th><th>Name</th><th>Type</th><th>Time Units</th></tr></thead>
          <tbody>
            {schedules.map((s, i) => (
              <tr key={i}>
                <td style={{ color: '#888', textAlign: 'center' }}>{i + 1}</td>
                <td>{s.name}</td>
                <td>{s.type}</td>
                <td>{s.timeUnits}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ padding: '2px 4px', borderTop: '1px solid #ccc', background: 'var(--chrome-bg)' }}>
        <button className="dialog-btn" onClick={addRow} style={{ fontSize: 10, padding: '1px 8px' }}>+ Add Row</button>
      </div>
    </div>
  );
}

function SetSheet() {
  const store = useModelStore();
  const sets = store.model.dataModules.sets;
  const addRow = () => {
    const n = sets.length + 1;
    store.addSet({ name: `Set ${n}`, type: 'Resource', members: [] });
  };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div style={{ overflowY: 'auto', flex: 1 }}>
        <table className="spreadsheet-table">
          <thead><tr><th>#</th><th>Name</th><th>Type</th><th>Members</th></tr></thead>
          <tbody>
            {sets.map((s, i) => (
              <tr key={i}>
                <td style={{ color: '#888', textAlign: 'center' }}>{i + 1}</td>
                <td>{s.name}</td>
                <td>{s.type}</td>
                <td>{s.members.map(m => m.name).join(', ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ padding: '2px 4px', borderTop: '1px solid #ccc', background: 'var(--chrome-bg)' }}>
        <button className="dialog-btn" onClick={addRow} style={{ fontSize: 10, padding: '1px 8px' }}>+ Add Row</button>
      </div>
    </div>
  );
}

export default function SpreadsheetView() {
  const ui = useUIStore();
  const tab = ui.activeSpreadsheetTab;

  return (
    <div style={{
      width: '100%', height: '100%',
      display: 'flex', flexDirection: 'column',
      background: 'var(--chrome-bg)',
      borderTop: '2px solid var(--chrome-border)',
    }}>
      {/* Tabs */}
      <div style={{ display: 'flex', borderBottom: '1px solid var(--chrome-border)', background: 'var(--chrome-bg)', flexShrink: 0 }}>
        {TABS.map(t => (
          <div
            key={t}
            onClick={() => ui.setActiveSpreadsheetTab(t)}
            style={{
              padding: '2px 10px',
              fontSize: 11,
              cursor: 'pointer',
              borderRight: '1px solid var(--chrome-border)',
              background: tab === t ? 'white' : 'var(--chrome-bg)',
              borderBottom: tab === t ? '1px solid white' : 'none',
              marginBottom: tab === t ? -1 : 0,
              fontWeight: tab === t ? 'bold' : 'normal',
            }}
          >
            {t}
          </div>
        ))}
      </div>

      {/* Content */}
      <div style={{ flex: 1, overflow: 'hidden' }}>
        {tab === 'Entity' && <EntitySheet />}
        {tab === 'Resource' && <ResourceSheet />}
        {tab === 'Queue' && <QueueSheet />}
        {tab === 'Variable' && <VariableSheet />}
        {tab === 'Schedule' && <ScheduleSheet />}
        {tab === 'Set' && <SetSheet />}
      </div>
    </div>
  );
}

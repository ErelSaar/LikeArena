import { useState } from 'react';
import DialogBase, { FieldRow, FieldInput, FieldSelect, DistributionEditor } from './DialogBase';
import type { ArenaModel, Distribution, ModuleConfig, ModuleType } from '../../modules/types';
import { TRANSFER_SCHEMA, refOptions } from '../../modules/transferSchema';

/** Dialog for the Advanced Transfer / ReadWrite modules, generated from their schema. */
export default function SchemaDialog({ type, config, model, onSave, onClose }: {
  type: ModuleType;
  config: ModuleConfig;
  model: ArenaModel;
  onSave: (config: ModuleConfig) => boolean;
  onClose: () => void;
}) {
  const [local, setLocal] = useState<Record<string, unknown>>(() => structuredClone(config) as unknown as Record<string, unknown>);
  const fields = TRANSFER_SCHEMA[type] ?? [];
  const set = (key: string, value: unknown) => setLocal(prev => ({ ...prev, [key]: value }));

  const handleOk = () => {
    const out = { ...local };
    if (type === 'Access') {
      const v = String(out.numberOfCells ?? '').trim();
      out.numberOfCells = v !== '' && Number.isFinite(Number(v)) ? Number(v) : v;
    }
    if (type === 'Seize' || type === 'Release') {
      out.resources = ((out.resources as { resourceName: string }[]) ?? []).filter(r => r.resourceName.trim());
    }
    if (type === 'ReadWrite') {
      out.assignments = ((out.assignments as { target: string }[]) ?? []).filter(a => a.target.trim());
    }
    if (onSave(out as unknown as ModuleConfig)) onClose();
  };

  return (
    <DialogBase title={`${type}: ${String(local.name)}`} onClose={onClose} onOk={handleOk} width={480}>
      <FieldRow label="Name">
        <FieldInput value={String(local.name ?? '')} onChange={v => set('name', v)} />
      </FieldRow>
      {fields.filter(f => !f.visible || f.visible(local)).map(f => {
        const value = local[f.key];
        if (f.kind === 'dist') {
          return (
            <div key={f.key}>
              <div style={{ fontWeight: 'bold', fontSize: 11, margin: '6px 0 2px' }}>{f.label}</div>
              <DistributionEditor dist={value as Distribution} onChange={d => set(f.key, d)} />
            </div>
          );
        }
        if (f.kind === 'resources') {
          const rows = (value as { resourceName: string; quantity: number | string }[]) ?? [];
          const names = refOptions(model, 'resources');
          return (
            <div key={f.key} style={{ marginTop: 6 }}>
              <div style={{ fontWeight: 'bold', fontSize: 11 }}>{f.label}</div>
              {rows.map((r, i) => (
                <div key={i} style={{ display: 'flex', gap: 4, alignItems: 'center', marginBottom: 2 }}>
                  <span style={{ fontSize: 11, minWidth: 20 }}>{i + 1}.</span>
                  <input className="field-input" list="schema-resource-names" aria-label={`Resource ${i + 1}`} value={r.resourceName}
                    style={{ width: 150 }}
                    onChange={e => set(f.key, rows.map((x, j) => (j === i ? { ...x, resourceName: e.target.value } : x)))} />
                  <input className="field-input" aria-label={`Quantity ${i + 1}`} value={String(r.quantity)} style={{ width: 50 }}
                    onChange={e => {
                      const v = e.target.value;
                      set(f.key, rows.map((x, j) => (j === i ? { ...x, quantity: v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : v } : x)));
                    }} />
                  <button className="dialog-btn" style={{ padding: '0 6px', fontSize: 10 }}
                    onClick={() => set(f.key, rows.filter((_, j) => j !== i))}>✕</button>
                </div>
              ))}
              <button className="dialog-btn" style={{ fontSize: 10 }}
                onClick={() => set(f.key, [...rows, { resourceName: names[0] ?? 'Resource 1', quantity: 1 }])}>+ Add Resource</button>
              <datalist id="schema-resource-names">{names.map(n => <option key={n} value={n} />)}</datalist>
            </div>
          );
        }
        if (f.kind === 'targets') {
          const rows = (value as { target: string }[]) ?? [];
          return (
            <div key={f.key} style={{ marginTop: 6 }}>
              <div style={{ fontWeight: 'bold', fontSize: 11 }}>{f.label}</div>
              {f.help && <div style={{ fontSize: 10, color: '#555', marginBottom: 3 }}>{f.help}</div>}
              {rows.map((r, i) => (
                <div key={i} style={{ display: 'flex', gap: 4, alignItems: 'center', marginBottom: 2 }}>
                  <span style={{ fontSize: 11, minWidth: 20 }}>{i + 1}.</span>
                  <input className="field-input" aria-label={`Assignment ${i + 1}`} value={r.target} style={{ width: 200 }}
                    placeholder="Attribute or variable, e.g. Qty or Table(2)"
                    onChange={e => set(f.key, rows.map((x, j) => (j === i ? { target: e.target.value } : x)))} />
                  <button className="dialog-btn" style={{ padding: '0 6px', fontSize: 10 }}
                    onClick={() => set(f.key, rows.filter((_, j) => j !== i))}>✕</button>
                </div>
              ))}
              <button className="dialog-btn" style={{ fontSize: 10 }} onClick={() => set(f.key, [...rows, { target: '' }])}>+ Add</button>
            </div>
          );
        }
        if (f.kind === 'select') {
          return (
            <FieldRow key={f.key} label={f.label}>
              <FieldSelect value={String(value ?? f.options?.[0] ?? '')} onChange={v => set(f.key, v)}
                options={(f.options ?? []).map(o => ({ value: o }))} width={180} />
            </FieldRow>
          );
        }
        const listId = f.kind === 'ref' ? `ref-${f.key}` : undefined;
        const opts = f.ref ? refOptions(model, f.ref) : [];
        return (
          <div key={f.key}>
            <FieldRow label={f.label}>
              <input className="field-input" list={listId} aria-label={f.label} value={String(value ?? '')}
                style={{ width: 180 }} onChange={e => set(f.key, e.target.value)} />
              {listId && <datalist id={listId}>{opts.map(o => <option key={o} value={o} />)}</datalist>}
            </FieldRow>
            {f.help && <div style={{ fontSize: 10, color: '#555', margin: '-2px 0 4px 126px' }}>{f.help}</div>}
            {f.ref && !opts.length && (
              <div style={{ fontSize: 10, color: '#a60', margin: '-2px 0 4px 126px' }}>
                No {f.ref} defined yet{f.ref === 'stations' ? ' — add a Station module.' : ' — add one in its spreadsheet.'}
              </div>
            )}
          </div>
        );
      })}
    </DialogBase>
  );
}

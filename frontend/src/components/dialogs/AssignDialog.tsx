import { useState } from 'react';
import DialogBase, { FieldRow, FieldInput, SectionHeader } from './DialogBase';
import type { AssignConfig, AssignEntry } from '../../modules/types';
import { PICTURES } from '../../animation/pictureNames';
import ExpressionInput from '../ExpressionInput';

interface Props {
  config: AssignConfig;
  onSave: (config: AssignConfig) => boolean;
  onClose: () => void;
}

export default function AssignDialog({ config, onSave, onClose }: Props) {
  const [local, setLocal] = useState<AssignConfig>({
    ...config,
    assignments: config.assignments.map(a => ({ ...a })),
  });

  const handleOk = () => {
    if (onSave(local)) onClose();
  };

  const updateAssignment = (i: number, a: AssignEntry) => {
    const assignments = [...local.assignments];
    assignments[i] = a;
    setLocal({ ...local, assignments });
  };

  const addAssignment = () => {
    setLocal({ ...local, assignments: [...local.assignments, { type: 'Attribute', attributeName: '', value: '' }] });
  };

  const removeAssignment = (i: number) => {
    setLocal({ ...local, assignments: local.assignments.filter((_, idx) => idx !== i) });
  };

  const typeOptions = [
    { value: 'Attribute' },
    { value: 'Variable' },
    { value: 'Entity Type' },
    { value: 'Picture' },
    { value: 'Other' },
  ];

  return (
    <DialogBase title={`Assign: ${local.name}`} onClose={onClose} onOk={handleOk} width={560} draft={local}>
      <FieldRow label="Name">
        <FieldInput value={local.name} onChange={v => setLocal({ ...local, name: v })} />
      </FieldRow>

      <SectionHeader title="Assignments" />
      <div style={{ marginBottom: 4 }}>
        <table style={{ width: '100%', fontSize: 11, borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ background: 'var(--chrome-bg)' }}>
              <th style={{ border: '1px solid var(--chrome-border)', padding: '1px 4px', width: 20 }}>#</th>
              <th style={{ border: '1px solid var(--chrome-border)', padding: '1px 4px', width: 100 }}>Type</th>
              <th style={{ border: '1px solid var(--chrome-border)', padding: '1px 4px' }}>Attribute / Variable Name</th>
              <th style={{ border: '1px solid var(--chrome-border)', padding: '1px 4px' }}>New Value</th>
              <th style={{ border: '1px solid var(--chrome-border)', padding: '1px 4px', width: 24 }}></th>
            </tr>
          </thead>
          <tbody>
            {local.assignments.map((a, i) => (
              <tr key={i}>
                <td style={{ border: '1px solid #ccc', padding: '1px 4px', textAlign: 'center', color: '#888' }}>{i + 1}</td>
                <td style={{ border: '1px solid #ccc', padding: 0 }}>
                  <select
                    value={a.type}
                    onChange={e => updateAssignment(i, { ...a, type: e.target.value as AssignEntry['type'] })}
                    style={{ width: '100%', border: 'none', fontSize: 11 }}
                  >
                    {typeOptions.map(o => <option key={o.value} value={o.value}>{o.value}</option>)}
                  </select>
                </td>
                <td style={{ border: '1px solid #ccc', padding: 0 }}>
                  <input
                    style={{ width: '100%', border: 'none', fontSize: 11, padding: '1px 2px' }}
                    value={a.type === 'Variable' ? (a.variableName ?? '') : (a.attributeName ?? '')}
                    disabled={a.type === 'Entity Type' || a.type === 'Picture'}
                    onChange={e => updateAssignment(i, {
                      ...a,
                      attributeName: a.type === 'Attribute' || a.type === 'Other' ? e.target.value : undefined,
                      variableName: a.type === 'Variable' ? e.target.value : undefined,
                    })}
                    placeholder={a.type === 'Attribute' ? 'Attribute name' : a.type === 'Variable' ? 'Variable name, e.g. Total or Bins(2)'
                      : a.type === 'Other' ? 'Attribute or variable(index)' : '-'}
                  />
                </td>
                <td style={{ border: '1px solid #ccc', padding: 0 }}>
                  {a.type === 'Entity Type' || a.type === 'Picture' ? (
                    <input
                      style={{ width: '100%', border: 'none', fontSize: 11, padding: '1px 2px' }}
                      list={a.type === 'Picture' ? 'assign-pictures' : undefined}
                      aria-label={`New value ${i + 1}`}
                      value={a.value}
                      onChange={e => updateAssignment(i, { ...a, value: e.target.value })}
                      placeholder={a.type === 'Entity Type' ? 'New entity type' : 'Picture name'}
                    />
                  ) : (
                    <ExpressionInput compact label={`New value ${i + 1}`} value={String(a.value ?? '')}
                      onChange={v => updateAssignment(i, { ...a, value: v })} placeholder="Expression, e.g. TNOW or x + 1" />
                  )}
                </td>
                <td style={{ border: '1px solid #ccc', padding: 0, textAlign: 'center' }}>
                  <button onClick={() => removeAssignment(i)} style={{ border: 'none', background: 'none', cursor: 'pointer', fontSize: 10, color: '#c00' }}>✕</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <datalist id="assign-pictures">{PICTURES.map(p => <option key={p} value={p} />)}</datalist>
        <button className="dialog-btn" onClick={addAssignment} style={{ marginTop: 4, fontSize: 10 }}>+ Add Assignment</button>
      </div>
    </DialogBase>
  );
}

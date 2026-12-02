import { useState } from 'react';
import DialogBase, { FieldRow, FieldInput, FieldSelect, SectionHeader } from './DialogBase';
import type { DecideConfig, DecideOutput } from '../../modules/types';
import ExpressionInput from '../ExpressionInput';

interface Props {
  config: DecideConfig;
  onSave: (config: DecideConfig) => boolean;
  onClose: () => void;
}

export default function DecideDialog({ config, onSave, onClose }: Props) {
  const [local, setLocal] = useState<DecideConfig>({
    ...config,
    outputs: config.outputs ? config.outputs.map(o => ({ ...o })) : [],
  });

  const handleOk = () => {
    if (onSave(local)) onClose();
  };

  const typeOptions = [
    { value: '2-Way by Chance' },
    { value: '2-Way by Condition' },
    { value: 'N-Way by Chance' },
    { value: 'N-Way by Condition' },
  ];

  const is2Way = local.type.startsWith('2-Way');
  const isChance = local.type.includes('by Chance');
  const isNWay = local.type.startsWith('N-Way');

  const addOutput = () => {
    setLocal({ ...local, outputs: [...(local.outputs ?? []), { label: `${(local.outputs?.length ?? 0) + 1}`, value: isChance ? '50' : '' }] });
  };

  const updateOutput = (i: number, o: DecideOutput) => {
    const outputs = [...(local.outputs ?? [])];
    outputs[i] = o;
    setLocal({ ...local, outputs });
  };

  const removeOutput = (i: number) => {
    setLocal({ ...local, outputs: (local.outputs ?? []).filter((_, idx) => idx !== i) });
  };

  return (
    <DialogBase title={`Decide: ${local.name}`} onClose={onClose} onOk={handleOk} width={460} draft={local}>
      <FieldRow label="Name">
        <FieldInput value={local.name} onChange={v => setLocal({ ...local, name: v })} />
      </FieldRow>
      <FieldRow label="Type">
        <FieldSelect
          value={local.type}
          onChange={v => setLocal({
            ...local,
            type: v as DecideConfig['type'],
            outputs: v.startsWith('N-Way') && !(local.outputs ?? []).length
              ? [{ label: '1', value: v.includes('Chance') ? '50' : '' }] : local.outputs,
          })}
          options={typeOptions}
          width={200}
        />
      </FieldRow>

      {is2Way && isChance && (
        <>
          <SectionHeader title="2-Way by Chance" />
          <FieldRow label="Percent True">
            <FieldInput
              value={local.percentTrue ?? 50}
              onChange={v => setLocal({ ...local, percentTrue: Number.isFinite(Number(v)) ? Math.min(100, Math.max(0, Number(v))) : 50 })}
              width={60}
            />
            <span style={{ fontSize: 11, marginLeft: 4 }}>% → True; {100 - (local.percentTrue ?? 50)}% → False</span>
          </FieldRow>
        </>
      )}

      {is2Way && !isChance && (
        <>
          <SectionHeader title="2-Way by Condition" />
          <FieldRow label="Condition (True if)">
            <ExpressionInput
              label="Condition"
              value={local.condition ?? ''}
              onChange={v => setLocal({ ...local, condition: v })}
              width={200}
            />
          </FieldRow>
          <div style={{ marginLeft: 126, fontSize: 10, color: '#666' }}>
            e.g., NQ(Process 1.Queue) &gt; 5
          </div>
        </>
      )}

      {isNWay && (
        <>
          <SectionHeader title={`N-Way ${isChance ? 'by Chance' : 'by Condition'} Outputs`} />
          <div style={{ fontSize: 10, color: '#555', margin: '0 0 4px 10px' }}>
            {isChance ? 'Each row: label and percentage. The rest goes to the Else exit.'
              : 'Each row: label and condition, checked in order. If none is true the entity leaves by Else.'}
          </div>
          <div style={{ marginLeft: 10 }}>
            {(local.outputs ?? []).map((o, i) => (
              <div key={i} style={{ display: 'flex', gap: 4, alignItems: 'center', marginBottom: 2 }}>
                <span style={{ fontSize: 11, minWidth: 20 }}>{i + 1}.</span>
                <FieldInput value={o.label} onChange={v => updateOutput(i, { ...o, label: v })} width={100} />
                {isChance
                  ? <FieldInput value={o.value} onChange={v => updateOutput(i, { ...o, value: v })} width={100} />
                  : <ExpressionInput label={`Condition ${i + 1}`} value={o.value} onChange={v => updateOutput(i, { ...o, value: v })} width={150} />}
                <span style={{ fontSize: 10, color: '#666' }}>{isChance ? '%' : 'condition'}</span>
                <button className="dialog-btn" onClick={() => removeOutput(i)} style={{ padding: '0 6px', fontSize: 10 }}>✕</button>
              </div>
            ))}
            <button className="dialog-btn" onClick={addOutput} style={{ marginTop: 2, fontSize: 10 }}>+ Add Output</button>
          </div>
        </>
      )}
    </DialogBase>
  );
}

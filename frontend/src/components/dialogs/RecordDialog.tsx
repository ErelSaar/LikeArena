import { useState } from 'react';
import DialogBase, { FieldRow, FieldInput, FieldSelect } from './DialogBase';
import type { RecordConfig } from '../../modules/types';
import ExpressionInput from '../ExpressionInput';

interface Props {
  config: RecordConfig;
  onSave: (config: RecordConfig) => boolean;
  onClose: () => void;
}

export default function RecordDialog({ config, onSave, onClose }: Props) {
  const [local, setLocal] = useState<RecordConfig>({ ...config });

  const handleOk = () => {
    if (onSave(local)) onClose();
  };

  const typeOptions = [
    { value: 'Count' },
    { value: 'Time Interval' },
    { value: 'Time Between' },
    { value: 'Expression' },
    { value: 'Entity Statistics' },
  ];

  return (
    <DialogBase title={`Record: ${local.name}`} onClose={onClose} onOk={handleOk} width={440} draft={local}>
      <FieldRow label="Name">
        <FieldInput value={local.name} onChange={v => setLocal({ ...local, name: v })} />
      </FieldRow>
      <FieldRow label="Type">
        <FieldSelect
          value={local.type}
          onChange={v => setLocal({ ...local, type: v as RecordConfig['type'] })}
          options={typeOptions}
          width={200}
        />
      </FieldRow>

      {local.type === 'Count' && (
        <>
          <FieldRow label="Value">
            <ExpressionInput
              label="Value"
              value={String(local.value ?? '1')}
              onChange={v => setLocal({ ...local, value: v })}
              width={120}
            />
            <span style={{ fontSize: 10, color: '#666', marginLeft: 4 }}>added per entity</span>
          </FieldRow>
          <FieldRow label="Counter Name">
            <FieldInput
              value={local.counterName ?? ''}
              onChange={v => setLocal({ ...local, counterName: v })}
            />
          </FieldRow>
        </>
      )}

      {(local.type === 'Time Interval' || local.type === 'Time Between') && (
        <>
          {local.type === 'Time Interval' && (
            <FieldRow label="Attribute">
              <FieldInput
                value={local.attribute ?? ''}
                onChange={v => setLocal({ ...local, attribute: v })}
              />
              <span style={{ fontSize: 10, color: '#666', marginLeft: 4 }}>records TNOW - attribute</span>
            </FieldRow>
          )}
          <FieldRow label="Tally Name">
            <FieldInput
              value={local.tallyName ?? ''}
              onChange={v => setLocal({ ...local, tallyName: v })}
            />
          </FieldRow>
        </>
      )}

      {local.type === 'Expression' && (
        <>
          <FieldRow label="Value (Expression)">
            <ExpressionInput
              label="Value (Expression)"
              value={String(local.value ?? '')}
              onChange={v => setLocal({ ...local, value: v })}
              width={200}
            />
          </FieldRow>
          <FieldRow label="Tally Name">
            <FieldInput
              value={local.tallyName ?? ''}
              onChange={v => setLocal({ ...local, tallyName: v })}
            />
          </FieldRow>
        </>
      )}

      {local.type === 'Entity Statistics' && (
        <div style={{ padding: '4px 0', fontSize: 11, color: '#444' }}>
          Records the entity's time statistics (VA, NVA, Wait, Transfer, Other, Total) under its
          entity type, as Dispose does, and lets the entity continue.
        </div>
      )}
    </DialogBase>
  );
}

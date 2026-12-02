import { useState } from 'react';
import DialogBase, { FieldRow, FieldInput, FieldSelect } from './DialogBase';
import type { BatchConfig } from '../../modules/types';
import ExpressionInput from '../ExpressionInput';

interface Props {
  config: BatchConfig;
  onSave: (config: BatchConfig) => boolean;
  onClose: () => void;
  entityNames: string[];
}

export default function BatchDialog({ config, onSave, onClose, entityNames: _entityNames }: Props) {
  const [local, setLocal] = useState<BatchConfig>({ ...config });

  const handleOk = () => {
    if (onSave(local)) onClose();
  };

  return (
    <DialogBase title={`Batch: ${local.name}`} onClose={onClose} onOk={handleOk} width={460} draft={local}>
      <FieldRow label="Name">
        <FieldInput value={local.name} onChange={v => setLocal({ ...local, name: v })} />
      </FieldRow>
      <FieldRow label="Type">
        <FieldSelect
          value={local.type}
          onChange={v => setLocal({ ...local, type: v as BatchConfig['type'] })}
          options={[{ value: 'Permanent' }, { value: 'Temporary' }]}
        />
      </FieldRow>
      <FieldRow label="Batch Size">
        <ExpressionInput
          label="Batch Size"
          value={String(local.batchSize ?? '')}
          onChange={v => setLocal({ ...local, batchSize: v.trim() === '' || isNaN(Number(v)) ? v : Number(v) })}
          width={80}
        />
      </FieldRow>
      <FieldRow label="Rule">
        <FieldSelect
          value={local.rule}
          onChange={v => setLocal({ ...local, rule: v as BatchConfig['rule'] })}
          options={[{ value: 'Any Entity' }, { value: 'By Attribute' }]}
        />
      </FieldRow>
      {local.rule === 'By Attribute' && (
        <FieldRow label="Attribute Name">
          <FieldInput
            value={local.attributeName ?? ''}
            onChange={v => setLocal({ ...local, attributeName: v })}
          />
        </FieldRow>
      )}
      <FieldRow label="Save Criterion">
        <FieldSelect
          value={local.saveCriterion}
          onChange={v => setLocal({ ...local, saveCriterion: v as BatchConfig['saveCriterion'] })}
          options={[{ value: 'Last' }, { value: 'First' }, { value: 'Product' }]}
        />
      </FieldRow>
      <FieldRow label="Representative Entity">
        <FieldInput
          value={local.representativeEntityType}
          onChange={v => setLocal({ ...local, representativeEntityType: v })}
        />
      </FieldRow>
    </DialogBase>
  );
}

import { useState } from 'react';
import DialogBase, { FieldRow, FieldInput, FieldSelect } from './DialogBase';
import type { SeparateConfig } from '../../modules/types';

interface Props {
  config: SeparateConfig;
  onSave: (config: SeparateConfig) => boolean;
  onClose: () => void;
}

export default function SeparateDialog({ config, onSave, onClose }: Props) {
  const [local, setLocal] = useState<SeparateConfig>({ ...config });

  const handleOk = () => {
    if (onSave(local)) onClose();
  };

  return (
    <DialogBase title={`Separate: ${local.name}`} onClose={onClose} onOk={handleOk} width={440}>
      <FieldRow label="Name">
        <FieldInput value={local.name} onChange={v => setLocal({ ...local, name: v })} />
      </FieldRow>
      <FieldRow label="Type">
        <FieldSelect
          value={local.type}
          onChange={v => setLocal({ ...local, type: v as SeparateConfig['type'] })}
          options={[{ value: 'Split Existing Batch' }, { value: 'Duplicate Original' }]}
          width={200}
        />
      </FieldRow>

      {local.type === 'Duplicate Original' && (
        <FieldRow label="# of Duplicates">
          <FieldInput
            value={local.numDuplicates ?? 1}
            onChange={v => setLocal({ ...local, numDuplicates: Number(v) || 1 })}
            width={60}
          />
        </FieldRow>
      )}

      {local.type === 'Split Existing Batch' && (
        <>
          <FieldRow label="Member Attributes">
            <FieldSelect
              value={local.memberAttributes ?? 'Take Attribute Values from Original'}
              onChange={v => setLocal({ ...local, memberAttributes: v as SeparateConfig['memberAttributes'] })}
              options={[
                { value: 'Take Specific Values' },
                { value: 'Take Attribute Values from Original' },
              ]}
              width={240}
            />
          </FieldRow>
          <FieldRow label="% Cost to Members">
            <FieldInput
              value={local.percentCostToMembers ?? 0}
              onChange={v => setLocal({ ...local, percentCostToMembers: Number(v) || 0 })}
              width={60}
            />
          </FieldRow>
        </>
      )}
    </DialogBase>
  );
}

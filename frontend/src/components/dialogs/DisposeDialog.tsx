import { useState } from 'react';
import DialogBase, { FieldRow, FieldInput } from './DialogBase';
import type { DisposeConfig } from '../../modules/types';

interface Props {
  config: DisposeConfig;
  onSave: (config: DisposeConfig) => boolean;
  onClose: () => void;
}

export default function DisposeDialog({ config, onSave, onClose }: Props) {
  const [local, setLocal] = useState<DisposeConfig>({ ...config });

  const handleOk = () => {
    if (onSave(local)) onClose();
  };

  return (
    <DialogBase title={`Dispose: ${local.name}`} onClose={onClose} onOk={handleOk} width={380}>
      <FieldRow label="Name">
        <FieldInput value={local.name} onChange={v => setLocal({ ...local, name: v })} />
      </FieldRow>
      <FieldRow label="Record Statistics">
        <input
          type="checkbox"
          checked={local.recordEntityStatistics}
          onChange={e => setLocal({ ...local, recordEntityStatistics: e.target.checked })}
        />
        <span style={{ marginLeft: 4, fontSize: 11 }}>Record entity statistics</span>
      </FieldRow>
    </DialogBase>
  );
}

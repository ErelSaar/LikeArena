import { useState } from 'react';
import DialogBase, { FieldRow, FieldInput, SectionHeader, DistributionEditor } from './DialogBase';
import type { CreateConfig } from '../../modules/types';

interface Props {
  config: CreateConfig;
  onSave: (config: CreateConfig) => void;
  onClose: () => void;
}

export default function CreateDialog({ config, onSave, onClose }: Props) {
  const [local, setLocal] = useState<CreateConfig>({ ...config });

  const handleOk = () => {
    onSave(local);
    onClose();
  };

  return (
    <DialogBase title={`Create: ${local.name}`} onClose={onClose} onOk={handleOk} width={480}>
      <FieldRow label="Name">
        <FieldInput value={local.name} onChange={v => setLocal({ ...local, name: v })} />
      </FieldRow>
      <FieldRow label="Entity Type">
        <FieldInput value={local.entityType} onChange={v => setLocal({ ...local, entityType: v })} />
      </FieldRow>

      <SectionHeader title="Time Between Arrivals" />
      <DistributionEditor
        dist={local.timeBetweenArrivals}
        onChange={d => setLocal({ ...local, timeBetweenArrivals: d })}
        includeSchedule={true}
      />

      <SectionHeader title="Entities per Arrival" />
      <FieldRow label="Entities per Arrival">
        <FieldInput
          value={local.entitiesPerArrival}
          onChange={v => setLocal({ ...local, entitiesPerArrival: Number(v) || 1 })}
          width={60}
        />
      </FieldRow>
      <FieldRow label="Max Arrivals">
        <FieldInput
          value={local.maxArrivals === -1 ? 'Infinite' : String(local.maxArrivals)}
          onChange={v => setLocal({ ...local, maxArrivals: v.toLowerCase() === 'infinite' ? -1 : (Number(v) || 1) })}
          width={80}
        />
        <span style={{ fontSize: 10, color: '#666' }}>(-1 or "Infinite" = no limit)</span>
      </FieldRow>
      <FieldRow label="First Creation">
        <FieldInput
          value={local.firstCreation}
          onChange={v => setLocal({ ...local, firstCreation: Number(v) || 0 })}
          width={80}
        />
      </FieldRow>
    </DialogBase>
  );
}

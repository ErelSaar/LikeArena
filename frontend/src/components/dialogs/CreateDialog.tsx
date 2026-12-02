import { useState } from 'react';
import DialogBase, { FieldRow, FieldInput, SectionHeader, DistributionEditor } from './DialogBase';
import type { CreateConfig } from '../../modules/types';
import ExpressionInput from '../ExpressionInput';

interface Props {
  config: CreateConfig;
  onSave: (config: CreateConfig) => boolean;
  onClose: () => void;
}

export default function CreateDialog({ config, onSave, onClose }: Props) {
  const [local, setLocal] = useState<CreateConfig>({ ...config });
  // Free-text fields, parsed on OK: Entities per Arrival may be an expression,
  // Max Arrivals accepts "Infinite".
  const [perArrival, setPerArrival] = useState(String(config.entitiesPerArrival));
  const [maxArrivals, setMaxArrivals] = useState(config.maxArrivals < 0 ? 'Infinite' : String(config.maxArrivals));
  const [firstCreation, setFirstCreation] = useState(String(config.firstCreation));

  const handleOk = () => {
    const per = perArrival.trim();
    const max = maxArrivals.trim();
    const maxNum = Number(max);
    const saved = onSave({
      ...local,
      entitiesPerArrival: per !== '' && Number.isFinite(Number(per)) ? Number(per) : per,
      maxArrivals: max === '' || max.toLowerCase() === 'infinite' || maxNum < 0 || !Number.isFinite(maxNum) ? -1 : Math.floor(maxNum),
      firstCreation: Math.max(0, Number(firstCreation) || 0),
    });
    if (saved) onClose();
  };

  return (
    <DialogBase title={`Create: ${local.name}`} onClose={onClose} onOk={handleOk} width={480} draft={local}>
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
        <ExpressionInput label="Entities per Arrival" value={String(perArrival)} onChange={setPerArrival} width={100} />
        <span style={{ fontSize: 10, color: '#666', marginLeft: 4 }}>number or expression</span>
      </FieldRow>
      <FieldRow label="Max Arrivals">
        <FieldInput value={maxArrivals} onChange={setMaxArrivals} width={80} />
        <span style={{ fontSize: 10, color: '#666', marginLeft: 4 }}>"Infinite" = no limit</span>
      </FieldRow>
      <FieldRow label="First Creation">
        <FieldInput value={firstCreation} onChange={setFirstCreation} width={80} />
      </FieldRow>
    </DialogBase>
  );
}

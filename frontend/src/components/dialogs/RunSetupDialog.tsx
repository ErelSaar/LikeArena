import { useState } from 'react';
import DialogBase, { FieldRow, FieldInput, FieldSelect, SectionHeader } from './DialogBase';
import type { RunSetup, ModelMetadata } from '../../modules/types';

interface Props {
  runSetup: RunSetup;
  metadata: ModelMetadata;
  onSave: (runSetup: RunSetup, metadata: ModelMetadata) => void;
  onClose: () => void;
}

export default function RunSetupDialog({ runSetup, metadata, onSave, onClose }: Props) {
  const [localRun, setLocalRun] = useState<RunSetup>({ ...runSetup });
  const [localMeta, setLocalMeta] = useState<ModelMetadata>({ ...metadata });

  const handleOk = () => {
    onSave(localRun, localMeta);
    onClose();
  };

  const timeUnitOptions = [
    { value: 'Seconds' }, { value: 'Minutes' }, { value: 'Hours' }, { value: 'Days' }
  ];

  return (
    <DialogBase title="Run Setup" onClose={onClose} onOk={handleOk} width={480}>
      <SectionHeader title="Project" />
      <FieldRow label="Title">
        <FieldInput value={localMeta.title} onChange={v => setLocalMeta({ ...localMeta, title: v })} />
      </FieldRow>
      <FieldRow label="Analyst">
        <FieldInput value={localMeta.analyst} onChange={v => setLocalMeta({ ...localMeta, analyst: v })} />
      </FieldRow>
      <FieldRow label="Description">
        <textarea
          value={localMeta.description}
          onChange={e => setLocalMeta({ ...localMeta, description: e.target.value })}
          style={{ width: 240, height: 50, fontSize: 11, resize: 'vertical',
            border: '1px solid #666', padding: 2 }}
        />
      </FieldRow>

      <SectionHeader title="Replication Parameters" />
      <FieldRow label="# of Replications">
        <FieldInput
          value={localRun.replications}
          onChange={v => setLocalRun({ ...localRun, replications: Math.max(1, Number(v) || 1) })}
          width={60}
        />
      </FieldRow>
      <FieldRow label="Replication Length">
        <FieldInput
          value={localRun.replicationLength}
          onChange={v => setLocalRun({ ...localRun, replicationLength: Number(v) || 480 })}
          width={80}
        />
        <FieldSelect
          value={localRun.timeUnit}
          onChange={v => setLocalRun({ ...localRun, timeUnit: v as RunSetup['timeUnit'] })}
          options={timeUnitOptions}
          width={90}
        />
      </FieldRow>
      <FieldRow label="Warm-up Period">
        <FieldInput
          value={localRun.warmupPeriod}
          onChange={v => setLocalRun({ ...localRun, warmupPeriod: Number(v) || 0 })}
          width={80}
        />
        <span style={{ fontSize: 11, marginLeft: 4 }}>{localRun.timeUnit}</span>
      </FieldRow>
      <FieldRow label="Hours per Day">
        <FieldInput
          value={localRun.hoursPerDay}
          onChange={v => setLocalRun({ ...localRun, hoursPerDay: Number(v) || 8 })}
          width={60}
        />
      </FieldRow>

      <SectionHeader title="Termination Condition" />
      <div className="field-row">
        <label className="field-label">Terminate by Condition:</label>
        <input
          type="checkbox"
          checked={localRun.terminateByCondition}
          onChange={e => setLocalRun({ ...localRun, terminateByCondition: e.target.checked })}
        />
      </div>
      {localRun.terminateByCondition && (
        <FieldRow label="Condition">
          <FieldInput
            value={localRun.terminateCondition ?? ''}
            onChange={v => setLocalRun({ ...localRun, terminateCondition: v })}
            width={200}
          />
        </FieldRow>
      )}
    </DialogBase>
  );
}

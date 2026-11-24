import { useState } from 'react';
import DialogBase, { FieldRow, FieldInput, FieldSelect, SectionHeader, DistributionEditor } from './DialogBase';
import type { ProcessConfig, ProcessResourceEntry } from '../../modules/types';

interface Props {
  config: ProcessConfig;
  onSave: (config: ProcessConfig) => void;
  onClose: () => void;
  resourceNames: string[];
}

export default function ProcessDialog({ config, onSave, onClose, resourceNames }: Props) {
  const [local, setLocal] = useState<ProcessConfig>({ ...config, resources: config.resources.map(r => ({ ...r })) });

  const handleOk = () => {
    onSave(local);
    onClose();
  };

  const updateResource = (i: number, r: ProcessResourceEntry) => {
    const resources = [...local.resources];
    resources[i] = r;
    setLocal({ ...local, resources });
  };

  const addResource = () => {
    setLocal({ ...local, resources: [...local.resources, { resourceName: resourceNames[0] ?? 'Resource 1', quantity: 1 }] });
  };

  const removeResource = (i: number) => {
    const resources = local.resources.filter((_, idx) => idx !== i);
    setLocal({ ...local, resources });
  };

  const actionOptions = [
    { value: 'Delay' },
    { value: 'Seize Delay' },
    { value: 'Seize Delay Release' },
    { value: 'Delay Release' },
  ];

  const allocationOptions = [
    { value: 'Value Added' },
    { value: 'Non-Value Added' },
    { value: 'Transfer' },
    { value: 'Wait' },
    { value: 'Other' },
  ];

  const needsSeize = local.action.includes('Seize');
  const needsDelay = local.action.includes('Delay');

  return (
    <DialogBase title={`Process: ${local.name}`} onClose={onClose} onOk={handleOk} width={500}>
      <FieldRow label="Name">
        <FieldInput value={local.name} onChange={v => setLocal({ ...local, name: v })} />
      </FieldRow>
      <FieldRow label="Type">
        <FieldSelect
          value={local.type}
          onChange={v => setLocal({ ...local, type: v as ProcessConfig['type'] })}
          options={[{ value: 'Standard' }, { value: 'SubModel' }]}
        />
      </FieldRow>
      <FieldRow label="Action">
        <FieldSelect
          value={local.action}
          onChange={v => setLocal({ ...local, action: v as ProcessConfig['action'] })}
          options={actionOptions}
        />
      </FieldRow>
      <FieldRow label="Priority">
        <FieldInput value={local.priority} onChange={v => setLocal({ ...local, priority: v })} width={120} />
      </FieldRow>

      {needsSeize && (
        <>
          <SectionHeader title="Resources" />
          <div style={{ marginLeft: 10 }}>
            {local.resources.map((r, i) => (
              <div key={i} style={{ display: 'flex', gap: 4, alignItems: 'center', marginBottom: 2 }}>
                <span style={{ fontSize: 11, minWidth: 20 }}>{i + 1}.</span>
                <FieldSelect
                  value={r.resourceName}
                  onChange={v => updateResource(i, { ...r, resourceName: v })}
                  options={resourceNames.length > 0
                    ? resourceNames.map(n => ({ value: n }))
                    : [{ value: r.resourceName }]}
                  width={140}
                />
                <FieldInput
                  value={r.quantity}
                  onChange={v => updateResource(i, { ...r, quantity: Number(v) || 1 })}
                  width={40}
                />
                <button className="dialog-btn" onClick={() => removeResource(i)} style={{ padding: '0 6px', fontSize: 10 }}>✕</button>
              </div>
            ))}
            <button className="dialog-btn" onClick={addResource} style={{ marginTop: 2, fontSize: 10 }}>+ Add Resource</button>
          </div>
        </>
      )}

      {needsDelay && (
        <>
          <SectionHeader title="Delay" />
          <FieldRow label="Allocation">
            <FieldSelect
              value={local.allocation}
              onChange={v => setLocal({ ...local, allocation: v as ProcessConfig['allocation'] })}
              options={allocationOptions}
            />
          </FieldRow>
          <DistributionEditor
            dist={local.delay}
            onChange={d => setLocal({ ...local, delay: d, delayType: d.type })}
          />
        </>
      )}
    </DialogBase>
  );
}

import type {
  ArenaModel, CreateConfig, ProcessConfig, BatchConfig, AssignConfig, DataModules,
} from './types';

export type DataKind = keyof DataModules;

export const DATA_KIND_LABEL: Record<DataKind, string> = {
  entities: 'Entity',
  queues: 'Queue',
  resources: 'Resource',
  variables: 'Variable',
  schedules: 'Schedule',
  sets: 'Set',
  sequences: 'Sequence',
  transporters: 'Transporter',
  distances: 'Distance',
  conveyors: 'Conveyor',
  segments: 'Segment',
  files: 'File',
  failures: 'Failure',
  stateSets: 'StateSet',
};

/**
 * Returns human-readable descriptions of everything in the model that refers to
 * the data-module row `name` of kind `kind`. Used to warn before deleting a row.
 */
export function findReferences(model: ArenaModel, kind: DataKind, name: string): string[] {
  const refs: string[] = [];
  const add = (s: string) => { if (!refs.includes(s)) refs.push(s); };

  for (const node of model.nodes) {
    const label = `${node.type} module "${node.config.name}"`;
    switch (kind) {
      case 'resources':
        if (node.type === 'Process' && (node.config as ProcessConfig).resources?.some(r => r.resourceName === name)) add(label);
        break;
      case 'entities':
        if (node.type === 'Create' && (node.config as CreateConfig).entityType === name) add(label);
        if (node.type === 'Batch' && (node.config as BatchConfig).representativeEntityType === name) add(label);
        break;
      case 'variables':
        if (node.type === 'Assign' && (node.config as AssignConfig).assignments?.some(a => a.type === 'Variable' && a.variableName === name)) add(label);
        break;
      case 'schedules':
        if (node.type === 'Create' && (node.config as CreateConfig).timeBetweenArrivals?.scheduleName === name) add(label);
        break;
      default:
        break;
    }
    const c = node.config as unknown as Record<string, unknown>;
    if (kind === 'transporters' && c.transporterName === name) add(label);
    if (kind === 'conveyors' && c.conveyorName === name) add(label);
    if (kind === 'files' && c.fileName === name) add(label);
  }
  if (kind === 'failures') {
    for (const r of model.dataModules.resources) if (r.failures?.some(f => f.failureName === name)) add(`Resource "${r.name}"`);
  }
  if (kind === 'resources') {
    for (const node of model.nodes) {
      if ((node.type === 'Seize' || node.type === 'Release')
        && (node.config as unknown as { resources: { resourceName: string }[] }).resources?.some(r => r.resourceName === name)) {
        add(`${node.type} module "${node.config.name}"`);
      }
    }
  }
  if (kind === 'stateSets') {
    for (const r of model.dataModules.resources) if (r.stateSet === name) add(`Resource "${r.name}"`);
  }
  if (kind === 'failures') {
    for (const ss of model.dataModules.stateSets) if (ss.states.some(s => s.autoState === name)) add(`StateSet "${ss.name}"`);
  }
  if (kind === 'distances') {
    for (const t of model.dataModules.transporters) if (t.distanceSet === name) add(`Transporter "${t.name}"`);
  }
  if (kind === 'segments') {
    for (const c of model.dataModules.conveyors) if (c.segmentSet === name) add(`Conveyor "${c.name}"`);
  }

  if (kind === 'schedules') {
    for (const r of model.dataModules.resources) {
      if (r.type === 'Based on Schedule' && r.scheduleName === name) add(`Resource "${r.name}"`);
    }
  }

  const setType = { resources: 'Resource', queues: 'Queue', entities: 'Entity' } as const;
  if (kind in setType) {
    const t = setType[kind as keyof typeof setType];
    for (const s of model.dataModules.sets) {
      if (s.type === t && s.members.some(m => m.name === name)) add(`Set "${s.name}"`);
    }
  }
  return refs;
}

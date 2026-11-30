import type {
  CreateConfig, DisposeConfig, ProcessConfig, DecideConfig,
  BatchConfig, SeparateConfig, AssignConfig, RecordConfig,
  ArenaModel, RunSetup, ModelMetadata, DataModules
} from './types';

export const defaultCreate = (): CreateConfig => ({
  name: 'Create',
  entityType: 'Entity 1',
  timeBetweenArrivals: { type: 'EXPO', mean: 10, units: 'Minutes' },
  entitiesPerArrival: 1,
  maxArrivals: -1,
  firstCreation: 0,
});

export const defaultDispose = (): DisposeConfig => ({
  name: 'Dispose',
  recordEntityStatistics: true,
});

export const defaultProcess = (): ProcessConfig => ({
  name: 'Process',
  type: 'Standard',
  action: 'Seize Delay Release',
  priority: 'Medium(2)',
  resources: [{ resourceName: 'Resource 1', quantity: 1 }],
  delayType: 'EXPO',
  delay: { type: 'EXPO', mean: 5, units: 'Minutes' },
  units: 'Minutes',
  allocation: 'Value Added',
});

export const defaultDecide = (): DecideConfig => ({
  name: 'Decide',
  type: '2-Way by Chance',
  percentTrue: 50,
});

export const defaultBatch = (): BatchConfig => ({
  name: 'Batch',
  type: 'Permanent',
  batchSize: 2,
  rule: 'Any Entity',
  saveCriterion: 'Last',
  representativeEntityType: 'Entity 1',
});

export const defaultSeparate = (): SeparateConfig => ({
  name: 'Separate',
  type: 'Duplicate Original',
  numDuplicates: 1,
  percentCostToMembers: 0,
});

export const defaultAssign = (): AssignConfig => ({
  name: 'Assign',
  assignments: [{ type: 'Attribute', attributeName: '', value: '' }],
});

export const defaultRecord = (): RecordConfig => ({
  name: 'Record',
  type: 'Count',
  counterName: 'Counter 1',
});

export const defaultRunSetup = (): RunSetup => ({
  replications: 1,
  replicationLength: 480,
  timeUnit: 'Minutes',
  baseTimeUnit: 'Minutes',
  seed: 12345,
  warmupPeriod: 0,
  hoursPerDay: 24,
  terminateByCondition: false,
});

export const defaultMetadata = (): ModelMetadata => ({
  title: 'Untitled Model',
  analyst: '',
  description: '',
});

export const defaultDataModules = (): DataModules => ({
  entities: [{ name: 'Entity 1', picture: 'Person', initialPicture: 'Person' }],
  queues: [],
  resources: [{ name: 'Resource 1', type: 'Fixed Capacity', capacity: 1, costPerBusy: 0, costPerHour: 0, costPerUse: 0 }],
  variables: [],
  schedules: [],
  sets: [],
});

export const defaultModel = (): ArenaModel => ({
  version: '1.0',
  metadata: defaultMetadata(),
  runSetup: defaultRunSetup(),
  nodes: [],
  edges: [],
  dataModules: defaultDataModules(),
});

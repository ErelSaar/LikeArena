import type {
  CreateConfig, DisposeConfig, ProcessConfig, DecideConfig,
  BatchConfig, SeparateConfig, AssignConfig, RecordConfig,
  ArenaModel, RunSetup, ModelMetadata, DataModules, ModuleConfig, ModuleType,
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

const dest = { destinationType: 'Station' as const, stationName: '' };

/** Default configuration of every module type (name is filled in by the caller). */
export const defaultConfigFor = (type: ModuleType): ModuleConfig => {
  switch (type) {
    case 'Create': return defaultCreate();
    case 'Dispose': return defaultDispose();
    case 'Process': return defaultProcess();
    case 'Decide': return defaultDecide();
    case 'Batch': return defaultBatch();
    case 'Separate': return defaultSeparate();
    case 'Assign': return defaultAssign();
    case 'Record': return defaultRecord();
    case 'Station': return { name: 'Station', stationName: '' };
    case 'Route': return { name: 'Route', routeTime: { type: 'Constant', value: 0, units: 'Minutes' }, ...dest };
    case 'Request': return { name: 'Request', transporterName: '', selectionRule: 'Cyclical', priority: 'Medium(2)' };
    case 'Transport': return { name: 'Transport', transporterName: '', ...dest };
    case 'Free': return { name: 'Free', transporterName: '' };
    case 'Access': return { name: 'Access', conveyorName: '', numberOfCells: 1 };
    case 'Convey': return { name: 'Convey', conveyorName: '', ...dest };
    case 'Exit': case 'Start': case 'Stop': return { name: type, conveyorName: '' };
    case 'ReadWrite': return { name: 'ReadWrite', type: 'Read from File', fileName: '', assignments: [{ target: '' }] };
    case 'Hold': return { name: 'Hold', type: 'Wait for Signal', waitForValue: '1', limit: '', condition: '' };
    case 'Signal': return { name: 'Signal', signalValue: '1', limit: '' };
    case 'Seize': return { name: 'Seize', priority: 'Medium(2)', resources: [{ resourceName: 'Resource 1', quantity: 1 }] };
    case 'Release': return { name: 'Release', resources: [{ resourceName: 'Resource 1', quantity: 1 }] };
    case 'Delay': return { name: 'Delay', delay: { type: 'Constant', value: 1, units: 'Minutes' }, allocation: 'Value Added' };
    case 'Match': return { name: 'Match', numberToMatch: '2', matchType: 'Any Entities', attributeName: '' };
  }
};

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
  sequences: [],
  transporters: [],
  distances: [],
  conveyors: [],
  segments: [],
  files: [],
  failures: [],
});

export const defaultModel = (): ArenaModel => ({
  version: '1.0',
  metadata: defaultMetadata(),
  runSetup: defaultRunSetup(),
  nodes: [],
  edges: [],
  dataModules: defaultDataModules(),
});

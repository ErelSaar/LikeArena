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
    case 'Clock': return { name: 'Clock', startTime: '00:00', format: '24h', width: 110, height: 40 };
    case 'Date': return { name: 'Date', startDate: '2026-01-01', startTime: '00:00', width: 150, height: 40 };
    case 'Variable': return { name: 'Variable', expression: 'TNOW', decimals: 2, fontSize: 16, color: '#000000', width: 100, height: 34 };
    case 'Level': return { name: 'Level', expression: '', min: '0', max: '10', fill: '#4a78c2', width: 36, height: 120 };
    case 'Plot': return { name: 'Plot', series: [{ expression: '', color: '#1f77b4' }], yMin: '', yMax: '', timeRange: '', width: 280, height: 170 };
    case 'Histogram': return { name: 'Histogram', expression: '', min: '0', max: '10', cells: '10', width: 240, height: 150 };
    case 'AnimQueue': return { name: 'Queue Animation', queueName: '', width: 150, height: 24 };
    case 'AnimResource': return { name: 'Resource Picture', resourceName: '', width: 70, height: 56 };
    case 'Line': return { name: 'Line', orientation: 'Horizontal', stroke: '#333333', strokeWidth: 2, width: 160, height: 20 };
    case 'Box': return { name: 'Box', stroke: '#333333', fill: '#ffffff', strokeWidth: 1, width: 160, height: 100 };
    case 'Ellipse': return { name: 'Ellipse', stroke: '#333333', fill: '#ffffff', strokeWidth: 1, width: 140, height: 90 };
    case 'Submodel': return { name: 'Submodel', description: '' };
    case 'Text': return { name: 'Text', text: 'Text', fontSize: 14, color: '#000000', width: 120, height: 28 };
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
  stateSets: [],
});

export const defaultModel = (): ArenaModel => ({
  version: '1.0',
  metadata: defaultMetadata(),
  runSetup: defaultRunSetup(),
  nodes: [],
  edges: [],
  dataModules: defaultDataModules(),
});

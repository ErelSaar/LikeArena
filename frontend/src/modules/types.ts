// LikeArena module type definitions
// All types mirror Arena's configuration fields exactly

export type TimeUnit = 'Seconds' | 'Minutes' | 'Hours' | 'Days';

export type DistributionType =
  | 'Constant'
  | 'EXPO'
  | 'NORM'
  | 'TRIA'
  | 'UNIF'
  | 'WEIB'
  | 'ERLA'
  | 'LOGN'
  | 'BETA'
  | 'GAMM'
  | 'Expression'
  | 'Schedule';

export interface Distribution {
  type: DistributionType;
  // Constant
  value?: number;
  // EXPO
  mean?: number;
  // NORM
  stdDev?: number;
  // TRIA
  min?: number;
  mode?: number;
  max?: number;
  // UNIF: min + max
  // WEIB
  scale?: number;
  shape?: number;
  // ERLA
  expMean?: number;
  kValue?: number;
  // LOGN
  logMean?: number;
  logStdDev?: number;
  // BETA
  alpha?: number;
  beta?: number;
  // GAMM: scale + shape
  // Expression
  expression?: string;
  // Schedule name ref
  scheduleName?: string;
  // Units
  units?: TimeUnit;
}

// ---- Flowchart Module Configs ----

export interface CreateConfig {
  name: string;
  entityType: string;
  timeBetweenArrivals: Distribution;
  entitiesPerArrival: number | string;
  maxArrivals: number; // -1 = Infinite
  firstCreation: number;
}

export interface ProcessResourceEntry {
  resourceName: string;
  quantity: number | string;
}

export type ProcessAction =
  | 'Delay'
  | 'Seize Delay'
  | 'Seize Delay Release'
  | 'Delay Release';

export type ProcessAllocation =
  | 'Value Added'
  | 'Non-Value Added'
  | 'Transfer'
  | 'Wait'
  | 'Other';

export interface ProcessConfig {
  name: string;
  type: 'Standard' | 'SubModel';
  action: ProcessAction;
  priority: string; // expression
  resources: ProcessResourceEntry[];
  delayType: DistributionType | 'None';
  delay: Distribution;
  units: TimeUnit;
  allocation: ProcessAllocation;
}

export type DecideType =
  | '2-Way by Chance'
  | '2-Way by Condition'
  | 'N-Way by Chance'
  | 'N-Way by Condition';

export interface DecideOutput {
  label: string;
  value: string; // probability or condition expression
}

export interface DecideConfig {
  name: string;
  type: DecideType;
  percentTrue?: number; // 0-100 for 2-Way by Chance
  condition?: string;   // expression for 2-Way by Condition
  outputs?: DecideOutput[]; // N-way
}

export type BatchType = 'Permanent' | 'Temporary';
export type BatchRule = 'Any Entity' | 'By Attribute';
export type BatchSaveCriterion = 'Last' | 'First' | 'Product';

export interface BatchConfig {
  name: string;
  type: BatchType;
  batchSize: number | string;
  rule: BatchRule;
  attributeName?: string;
  saveCriterion: BatchSaveCriterion;
  representativeEntityType: string;
}

export type SeparateType = 'Split Existing Batch' | 'Duplicate Original';
export type SeparateMemberAttributes = 'Take Specific Values' | 'Take Attribute Values from Original';

export interface SeparateConfig {
  name: string;
  type: SeparateType;
  numDuplicates?: number | string;
  memberAttributes?: SeparateMemberAttributes;
  percentCostToMembers?: number;
}

export type AssignType = 'Attribute' | 'Variable' | 'Entity Type' | 'Picture' | 'Other';

export interface AssignEntry {
  type: AssignType;
  attributeName?: string;
  variableName?: string;
  value: string; // expression
}

export interface AssignConfig {
  name: string;
  assignments: AssignEntry[];
}

export type RecordType =
  | 'Count'
  | 'Time Interval'
  | 'Time Between'
  | 'Expression'
  | 'Entity Statistics';

export interface RecordConfig {
  name: string;
  type: RecordType;
  value?: string; // expression or attribute name
  counterName?: string;
  tallyName?: string;
  attribute?: string;
  recordInto?: 'Tally' | 'Counter';
}

export type DisposeConfig = {
  name: string;
  recordEntityStatistics: boolean;
};

// ---- Advanced Transfer / Advanced Process module configs ----

export type DestinationType = 'Station' | 'By Sequence' | 'Attribute' | 'Expression';

/** Where Route / Transport / Convey send the entity. */
export interface Destination {
  destinationType: DestinationType;
  stationName?: string;
  attributeName?: string;
  expression?: string;
}

export interface StationConfig { name: string; stationName: string }
export interface RouteConfig extends Destination { name: string; routeTime: Distribution }
export type TransporterSelectionRule = 'Cyclical' | 'Random' | 'Preferred Order' | 'Smallest Distance' | 'Largest Distance';
export interface RequestConfig { name: string; transporterName: string; selectionRule: TransporterSelectionRule; priority: string }
export interface TransportConfig extends Destination { name: string; transporterName: string }
export interface FreeConfig { name: string; transporterName: string }
export interface AccessConfig { name: string; conveyorName: string; numberOfCells: number | string }
export interface ConveyConfig extends Destination { name: string; conveyorName: string }
export interface ConveyorActionConfig { name: string; conveyorName: string }   // Exit, Start, Stop
export interface ReadWriteConfig {
  name: string;
  type: 'Read from File';
  fileName: string;
  /** Attributes / variables that receive the values of one record, in order. */
  assignments: { target: string }[];
}

export interface HoldConfig {
  name: string;
  type: 'Wait for Signal' | 'Scan for Condition';
  waitForValue: string;
  limit: string;
  condition: string;
}
export interface SignalConfig { name: string; signalValue: string; limit: string }
export interface SeizeConfig { name: string; priority: string; resources: ProcessResourceEntry[] }
export interface ReleaseConfig { name: string; resources: ProcessResourceEntry[] }
export interface DelayConfig { name: string; delay: Distribution; allocation: ProcessAllocation }
export interface MatchConfig {
  name: string;
  numberToMatch: string;     // '2'..'5'
  matchType: 'Any Entities' | 'Based on Attribute';
  attributeName: string;
}

/** Config of Animate / Draw objects; unused fields are simply absent. */
export interface AnnotationConfig {
  name: string;
  width?: number;
  height?: number;
  /** Stacking order (Bring to Front / Send to Back). */
  z?: number;
  // Clock / Date
  startTime?: string;           // "06:00"
  startDate?: string;           // "2026-01-01"
  format?: '24h' | '12h';
  // Variable / Level / Histogram
  expression?: string;
  decimals?: number;
  min?: string;
  max?: string;
  cells?: string;
  // Plot
  series?: { expression: string; color: string }[];
  yMin?: string;
  yMax?: string;
  timeRange?: string;
  // AnimQueue / AnimResource
  queueName?: string;
  resourceName?: string;
  // Draw
  stroke?: string;
  fill?: string;
  strokeWidth?: number;
  orientation?: 'Horizontal' | 'Vertical' | 'Diagonal Down' | 'Diagonal Up';
  text?: string;
  fontSize?: number;
  color?: string;
}

// ---- Data Module Configs ----

export interface EntityData {
  name: string;
  picture: string;
  initialPicture: string;
  /** Holding Cost / Hour (Arena costing). */
  costPerHour?: number;
}

export type QueueDiscipline = 'FIFO' | 'LIFO' | 'Lowest Attribute Value' | 'Highest Attribute Value' | 'Cyclical';

export interface QueueData {
  name: string;
  type: QueueDiscipline;
  attributeName?: string;
  shared: boolean;
}

export type ResourceType = 'Fixed Capacity' | 'Based on Schedule' | 'Infinite Capacity';

export interface ResourceData {
  name: string;
  type: ResourceType;
  capacity: number;
  scheduleName?: string;
  costPerBusy: number;
  costPerHour: number;
  costPerUse: number;
  /** StateSet Name: named states of the resource (Arena StateSet data module). */
  stateSet?: string;
  failuresAllowed?: boolean;
  /** Failures attached to this resource (Failure data module) and their rule. */
  failures?: { failureName: string; rule: 'Ignore' | 'Wait' }[];
}

export interface VariableData {
  name: string;
  /** One value, or a comma-separated list for arrays (row by row). */
  initialValue: number | string;
  /** Arena "Report Statistics": time-average, min and max of a scalar variable. */
  reportStatistics?: boolean;
  rows?: number;
  columns?: number;
}

export type ScheduleType = 'Capacity' | 'Arrival' | 'Other';
export type ScheduleTimeUnits = TimeUnit;

export interface ScheduleEntry {
  value: number;
  duration: number;
}

export interface ScheduleData {
  name: string;
  type: ScheduleType;
  timeUnits: ScheduleTimeUnits;
  durations: ScheduleEntry[];
}

export type SetType = 'Resource' | 'Queue' | 'Entity' | 'Other';

export interface SetMember {
  name: string;
}

export interface SetData {
  name: string;
  type: SetType;
  members: SetMember[];
}

// ---- Model-level types ----

export type BasicModuleType = 'Create' | 'Dispose' | 'Process' | 'Decide' | 'Batch' | 'Separate' | 'Assign' | 'Record';
export type TransferModuleType =
  | 'Station' | 'Route' | 'Request' | 'Transport' | 'Free' | 'Access' | 'Convey' | 'Exit' | 'Start' | 'Stop';
export type ProcessModuleType = 'Hold' | 'Signal' | 'Seize' | 'Delay' | 'Release' | 'Match' | 'ReadWrite';
/** Animate toolbar objects (live during a run) and Draw toolbar shapes. They are not part of the logic. */
export type AnimateType = 'Clock' | 'Date' | 'Variable' | 'Level' | 'Plot' | 'Histogram' | 'AnimQueue' | 'AnimResource';
export type DrawType = 'Line' | 'Box' | 'Ellipse' | 'Text';
export type AnnotationType = AnimateType | DrawType;
/** A Submodel groups modules on the canvas (no simulation logic of its own). */
export type ModuleType = BasicModuleType | TransferModuleType | ProcessModuleType | AnnotationType | 'Submodel';

export interface SubmodelConfig { name: string; description?: string }

export type ModuleConfig =
  | CreateConfig
  | DisposeConfig
  | ProcessConfig
  | DecideConfig
  | BatchConfig
  | SeparateConfig
  | AssignConfig
  | RecordConfig
  | StationConfig
  | RouteConfig
  | RequestConfig
  | TransportConfig
  | FreeConfig
  | AccessConfig
  | ConveyConfig
  | ConveyorActionConfig
  | ReadWriteConfig
  | HoldConfig
  | SignalConfig
  | SeizeConfig
  | ReleaseConfig
  | DelayConfig
  | MatchConfig
  | AnnotationConfig
  | SubmodelConfig;

export interface ArenaNode {
  id: string;
  type: ModuleType;
  position: { x: number; y: number };
  config: ModuleConfig;
  label?: string;
  /** Id of the Submodel this module is in (none = Top-Level). */
  submodel?: string;
}

export interface ArenaEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle: string;
  targetHandle: string;
  label?: string;
}

export interface RunSetup {
  replications: number;
  /** Replication length in `timeUnit`. */
  replicationLength: number;
  timeUnit: TimeUnit;
  /** Units in which statistics are reported (Arena "Base Time Units"). Defaults to `timeUnit`. */
  baseTimeUnit?: TimeUnit;
  /** Random number seed; the same seed reproduces the same results. */
  seed?: number;
  warmupPeriod: number;
  hoursPerDay: number;
  terminateByCondition: boolean;
  terminateCondition?: string;
}

export interface ModelMetadata {
  title: string;
  analyst: string;
  description: string;
}

export interface SequenceData { name: string; steps: { station: string; assignments: string }[] }
export interface TransporterData {
  name: string; units: number; velocity: number; timeUnits: TimeUnit; distanceSet: string; initialStation: string;
}
export interface DistanceData { name: string; entries: { from: string; to: string; distance: number }[] }
export interface ConveyorData {
  name: string; segmentSet: string; velocity: number; timeUnits: TimeUnit; cellSize: number;
  type: 'Accumulating' | 'Non-Accumulating'; initialStatus: 'Active' | 'Inactive';
}
export interface SegmentData { name: string; beginningStation: string; entries: { nextStation: string; length: number }[] }
export interface FailureData {
  name: string;
  type: 'Count' | 'Time';
  count: string;          // uses between failures (Count)
  upTime: string;         // time between failures (Time), expression e.g. EXPO(60)
  upTimeUnits: TimeUnit;
  downTime: string;       // repair time, expression
  downTimeUnits: TimeUnit;
}

/**
 * Arena StateSet: named resource states. autoState links a state to an automatic state
 * (Idle, Busy, Failed, Inactive) or to a Failure; '' = a state set by Seize (Resource State).
 */
export interface StateSetData { name: string; states: { state: string; autoState: string }[] }

export interface FileData {
  name: string;
  /** Text of the file, stored in the model (uploaded from the computer). */
  content: string;
  fileName?: string;
  delimiter: 'Comma' | 'Whitespace';
  skipHeader: boolean;
  endOfFile: 'Dispose' | 'Rewind' | 'Error' | 'Ignore';
}

export interface DataModules {
  entities: EntityData[];
  queues: QueueData[];
  resources: ResourceData[];
  variables: VariableData[];
  schedules: ScheduleData[];
  sets: SetData[];
  sequences: SequenceData[];
  transporters: TransporterData[];
  distances: DistanceData[];
  conveyors: ConveyorData[];
  segments: SegmentData[];
  files: FileData[];
  failures: FailureData[];
  stateSets: StateSetData[];
}

/** Arena Named View: a saved canvas position with a one-key hot key. */
export interface NamedView { name: string; key: string; x: number; y: number; zoom: number; submodel?: string | null }

export interface ArenaModel {
  version: string;
  metadata: ModelMetadata;
  runSetup: RunSetup;
  nodes: ArenaNode[];
  edges: ArenaEdge[];
  dataModules: DataModules;
  views?: NamedView[];
  /** Process Analyzer scenarios (Tools > Process Analyzer). */
  scenarios?: ScenarioSet;
}

// ---- Process Analyzer ----

/** A control changed between scenarios: a Fixed Capacity resource's capacity or a variable's initial value. */
export interface ScenarioControl {
  kind: 'resource' | 'variable';
  name: string;
}

/** A response compared between scenarios: one statistic of the Category Overview report. */
export interface ScenarioResponse {
  category: string;          // ReportCategory, e.g. 'queues'
  name: string;              // element, e.g. 'Process 1.Queue'
  stat: string;              // statistic key, e.g. 'WaitingTime'
  goal?: 'min' | 'max';      // used to identify the best scenarios
}

export interface Scenario {
  id: string;
  name: string;
  include: boolean;
  /** '' = this model; otherwise the id of an attached program (another model). */
  program: string;
  /** Control key ('resource:Clerk') -> value; empty or missing = the model's own value. */
  values: Record<string, string>;
  replications: number;
}

/** Another model used by scenarios (Arena: each scenario names a program file). */
export interface ScenarioProgram {
  id: string;
  name: string;
  model: ArenaModel;
}

export interface ScenarioSet {
  controls: ScenarioControl[];
  responses: ScenarioResponse[];
  scenarios: Scenario[];
  programs: ScenarioProgram[];
}

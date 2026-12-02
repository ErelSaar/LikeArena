import { z } from 'zod';
import type { ArenaModel, ArenaNode, ArenaEdge, ModuleConfig, ModuleType, DataModules, ScenarioSet } from '../modules/types';
import { defaultModel, defaultRunSetup, defaultMetadata, defaultConfigFor } from '../modules/defaults';

// ---------------------------------------------------------------------------
// LikeArena model file format
//
//   { "format": "likearena", "formatVersion": 2, "savedAt": "...", "model": {...} }
//
// Version 1 files (written before the envelope existed) are the bare model
// object; they are migrated on open. Opening never trusts the file: it is
// validated against a schema and normalised (missing fields get defaults) so
// that an old or hand-edited file cannot crash the editor later.
// ---------------------------------------------------------------------------

export const FILE_FORMAT = 'likearena';
export const FILE_FORMAT_VERSION = 2;
export const FILE_EXTENSION = '.likearena';
export const ACCEPTED_EXTENSIONS = ['.likearena', '.json'];

export class ModelFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ModelFileError';
  }
}

export interface ParsedModelFile {
  model: ArenaModel;
  /** Non-fatal problems that were repaired while opening. */
  warnings: string[];
}

const MODULE_TYPES = ['Create', 'Dispose', 'Process', 'Decide', 'Batch', 'Separate', 'Assign', 'Record',
  'Station', 'Route', 'Request', 'Transport', 'Free', 'Access', 'Convey', 'Exit', 'Start', 'Stop', 'ReadWrite',
  'Hold', 'Signal', 'Seize', 'Delay', 'Release', 'Match',
  'Clock', 'Date', 'Variable', 'Level', 'Plot', 'Histogram', 'AnimQueue', 'AnimResource', 'Line', 'Box', 'Ellipse', 'Text',
  'Submodel'] as const;

const DEFAULT_CONFIG = (type: ModuleType): ModuleConfig => defaultConfigFor(type);

const nodeSchema = z.object({
  id: z.string().min(1),
  type: z.enum(MODULE_TYPES),
  position: z.object({ x: z.number(), y: z.number() }),
  config: z.looseObject({ name: z.string().min(1, 'module name must not be empty') }),
  label: z.string().optional(),
  submodel: z.string().optional(),
});

const edgeSchema = z.object({
  id: z.string().min(1),
  source: z.string().min(1),
  target: z.string().min(1),
  sourceHandle: z.string().nullish(),
  targetHandle: z.string().nullish(),
  label: z.string().optional(),
});

const namedRow = z.looseObject({ name: z.string().min(1, 'name must not be empty') });

const modelSchema = z.object({
  version: z.string().optional(),
  metadata: z.looseObject({}).optional(),
  runSetup: z.looseObject({}).optional(),
  nodes: z.array(nodeSchema),
  edges: z.array(edgeSchema),
  scenarios: z.object({
    controls: z.array(z.object({ kind: z.enum(['resource', 'variable']), name: z.string() })),
    responses: z.array(z.object({ category: z.string(), name: z.string(), stat: z.string(), goal: z.enum(['min', 'max']).optional() })),
    scenarios: z.array(z.object({
      id: z.string(), name: z.string(), include: z.boolean(), program: z.string(),
      values: z.record(z.string(), z.string()), replications: z.number().int().positive(),
    })),
    programs: z.array(z.object({ id: z.string(), name: z.string(), model: z.looseObject({ nodes: z.array(z.unknown()), edges: z.array(z.unknown()) }) })),
  }).optional(),
  views: z.array(z.object({
    name: z.string(), key: z.string().length(1), x: z.number(), y: z.number(), zoom: z.number().positive(),
    submodel: z.string().nullish(),
  })).optional(),
  dataModules: z.object({
    entities: z.array(namedRow).optional(),
    queues: z.array(namedRow).optional(),
    resources: z.array(namedRow).optional(),
    variables: z.array(namedRow).optional(),
    schedules: z.array(namedRow).optional(),
    sets: z.array(namedRow).optional(),
    sequences: z.array(namedRow).optional(),
    transporters: z.array(namedRow).optional(),
    distances: z.array(namedRow).optional(),
    conveyors: z.array(namedRow).optional(),
    segments: z.array(namedRow).optional(),
    files: z.array(namedRow).optional(),
    failures: z.array(namedRow).optional(),
    stateSets: z.array(namedRow).optional(),
  }).optional(),
});

const envelopeSchema = z.object({
  format: z.literal(FILE_FORMAT),
  formatVersion: z.number().int().positive(),
  model: z.unknown(),
});

const DATA_ROW_DEFAULTS: { [K in keyof DataModules]: () => DataModules[K][number] } = {
  entities: () => ({ name: '', picture: 'Person', initialPicture: 'Person' }),
  queues: () => ({ name: '', type: 'FIFO', shared: false }),
  resources: () => ({ name: '', type: 'Fixed Capacity', capacity: 1, costPerBusy: 0, costPerHour: 0, costPerUse: 0 }),
  variables: () => ({ name: '', initialValue: 0 }),
  schedules: () => ({ name: '', type: 'Capacity', timeUnits: 'Hours', durations: [] }),
  sets: () => ({ name: '', type: 'Resource', members: [] }),
  sequences: () => ({ name: '', steps: [] }),
  transporters: () => ({ name: '', units: 1, velocity: 1, timeUnits: 'Minutes', distanceSet: '', initialStation: '' }),
  distances: () => ({ name: '', entries: [] }),
  conveyors: () => ({ name: '', segmentSet: '', velocity: 1, timeUnits: 'Minutes', cellSize: 1, type: 'Non-Accumulating', initialStatus: 'Active' }),
  segments: () => ({ name: '', beginningStation: '', entries: [] }),
  files: () => ({ name: '', content: '', delimiter: 'Comma', skipHeader: false, endOfFile: 'Dispose' }),
  failures: () => ({ name: '', type: 'Time', count: '', upTime: '', upTimeUnits: 'Hours', downTime: '', downTimeUnits: 'Minutes' }),
  stateSets: () => ({ name: '', states: [] }),
};

function formatZodError(error: z.ZodError): string {
  const issue = error.issues[0];
  const path = issue.path.length ? issue.path.join('.') : '(root)';
  return `${path}: ${issue.message}`;
}

/** Serialises a model into the current file format. */
export function serializeModel(model: ArenaModel): string {
  return JSON.stringify({
    format: FILE_FORMAT,
    formatVersion: FILE_FORMAT_VERSION,
    savedAt: new Date().toISOString(),
    model,
  }, null, 2);
}

/** Parses, migrates, validates and normalises the text of a model file. */
export function parseModelFile(text: string): ParsedModelFile {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new ModelFileError('The file is not valid JSON, so it is not a LikeArena model.');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new ModelFileError('The file does not contain a LikeArena model.');
  }

  // --- Migration ---------------------------------------------------------
  let modelData: unknown;
  const obj = raw as Record<string, unknown>;
  if ('format' in obj) {
    const env = envelopeSchema.safeParse(obj);
    if (!env.success) throw new ModelFileError(`Unrecognised file header (${formatZodError(env.error)}).`);
    if (env.data.formatVersion > FILE_FORMAT_VERSION) {
      throw new ModelFileError(
        `This file was saved by a newer version of LikeArena (format ${env.data.formatVersion}); ` +
        `this version reads up to format ${FILE_FORMAT_VERSION}.`);
    }
    modelData = env.data.model;
  } else if ('nodes' in obj && 'edges' in obj) {
    modelData = obj; // format 1: bare model object
  } else {
    throw new ModelFileError('The file does not contain a LikeArena model (no "nodes"/"edges").');
  }

  // --- Validation --------------------------------------------------------
  const parsed = modelSchema.safeParse(modelData);
  if (!parsed.success) {
    throw new ModelFileError(`The model file is invalid at ${formatZodError(parsed.error)}.`);
  }
  const m = parsed.data;
  const warnings: string[] = [];

  const ids = new Set<string>();
  for (const n of m.nodes) {
    if (ids.has(n.id)) throw new ModelFileError(`The model file is invalid: module id "${n.id}" is used twice.`);
    ids.add(n.id);
  }

  // --- Normalisation -----------------------------------------------------
  const base = defaultModel();
  const nodes: ArenaNode[] = m.nodes.map(n => ({
    id: n.id,
    type: n.type,
    position: n.position,
    config: { ...DEFAULT_CONFIG(n.type), ...n.config } as ModuleConfig,
    ...(n.label !== undefined ? { label: n.label } : {}),
    ...(n.submodel !== undefined ? { submodel: n.submodel } : {}),
  }));
  // A module in a Submodel that does not exist is put on the Top-Level.
  const submodelIds = new Set(nodes.filter(n => n.type === 'Submodel').map(n => n.id));
  for (const n of nodes) {
    if (n.submodel !== undefined && (!submodelIds.has(n.submodel) || n.submodel === n.id)) {
      warnings.push(`Moved ${n.config.name} to the Top-Level: its submodel is missing.`);
      delete n.submodel;
    }
  }

  const edges: ArenaEdge[] = [];
  const edgeIds = new Set<string>();
  for (const e of m.edges) {
    if (!ids.has(e.source) || !ids.has(e.target)) {
      warnings.push(`Removed a connection that pointed to a missing module (${e.id}).`);
      continue;
    }
    if (edgeIds.has(e.id)) {
      warnings.push(`Removed a duplicate connection (${e.id}).`);
      continue;
    }
    edgeIds.add(e.id);
    edges.push({
      id: e.id,
      source: e.source,
      target: e.target,
      sourceHandle: e.sourceHandle ?? 'out',
      targetHandle: e.targetHandle ?? 'in',
      ...(e.label !== undefined ? { label: e.label } : {}),
    });
  }

  const dm = m.dataModules;
  const dataModules = {} as DataModules;
  for (const kind of Object.keys(DATA_ROW_DEFAULTS) as (keyof DataModules)[]) {
    const rows = dm?.[kind];
    (dataModules as unknown as Record<string, unknown[]>)[kind] = rows === undefined
      ? base.dataModules[kind]
      : rows.map(r => ({ ...DATA_ROW_DEFAULTS[kind](), ...r }));
  }

  const model: ArenaModel = {
    version: m.version ?? base.version,
    metadata: { ...defaultMetadata(), ...(m.metadata ?? {}) } as ArenaModel['metadata'],
    runSetup: {
      ...defaultRunSetup(),
      // Files from before Base Time Units existed reported in the replication length unit.
      ...(m.runSetup && !('baseTimeUnit' in m.runSetup) && typeof m.runSetup.timeUnit === 'string'
        ? { baseTimeUnit: m.runSetup.timeUnit } : {}),
      ...(m.runSetup ?? {}),
    } as ArenaModel['runSetup'],
    nodes,
    edges,
    dataModules,
    ...(m.views?.length ? { views: m.views } : {}),
    ...(m.scenarios ? { scenarios: m.scenarios as unknown as ScenarioSet } : {}),
  };
  return { model, warnings };
}

/** Suggested file name for a model, e.g. "Bank Model.likearena". */
export function suggestedFileName(model: ArenaModel, currentName: string | null): string {
  if (currentName) return currentName;
  const title = (model.metadata.title || 'Untitled Model').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() || 'model';
  return `${title}${FILE_EXTENSION}`;
}

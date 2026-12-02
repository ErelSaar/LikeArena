import { describe, it, expect } from 'vitest';
import { parseModelFile, serializeModel, ModelFileError, FILE_FORMAT_VERSION, suggestedFileName } from './modelFile';
import { defaultModel, defaultProcess } from '../modules/defaults';
import type { ArenaModel } from '../modules/types';

function sampleModel(): ArenaModel {
  const m = defaultModel();
  m.metadata.title = 'Bank';
  m.nodes = [
    { id: 'c', type: 'Create', position: { x: 0, y: 0 }, config: { name: 'Create 1', entityType: 'Entity 1', timeBetweenArrivals: { type: 'EXPO', mean: 4, units: 'Minutes' }, entitiesPerArrival: 1, maxArrivals: -1, firstCreation: 0 } },
    { id: 'p', type: 'Process', position: { x: 200, y: 0 }, config: { ...defaultProcess(), name: 'Teller' } },
    { id: 'd', type: 'Dispose', position: { x: 400, y: 0 }, config: { name: 'Exit', recordEntityStatistics: true } },
  ];
  m.edges = [
    { id: 'e1', source: 'c', target: 'p', sourceHandle: 'out', targetHandle: 'in' },
    { id: 'e2', source: 'p', target: 'd', sourceHandle: 'out', targetHandle: 'in' },
  ];
  m.dataModules.schedules = [{ name: 'Shift', type: 'Capacity', timeUnits: 'Hours', durations: [{ value: 2, duration: 8 }] }];
  m.runSetup.replications = 10;
  return m;
}

describe('model file', () => {
  it('round-trips a model exactly', () => {
    const m = sampleModel();
    const text = serializeModel(m);
    const env = JSON.parse(text);
    expect(env.format).toBe('likearena');
    expect(env.formatVersion).toBe(FILE_FORMAT_VERSION);
    const { model, warnings } = parseModelFile(text);
    expect(warnings).toEqual([]);
    expect(model).toEqual(m);
  });

  it('keeps Process Analyzer scenarios and attached programs', () => {
    const m = defaultModel();
    const program = defaultModel();
    program.metadata.title = 'Two queues';
    const set: NonNullable<ArenaModel['scenarios']> = {
      controls: [{ kind: 'resource', name: 'Resource 1' }],
      responses: [{ category: 'queues', name: 'Process 1.Queue', stat: 'WaitingTime', goal: 'min' }],
      scenarios: [
        { id: 'a', name: 'Base', include: true, program: '', values: {}, replications: 10 },
        { id: 'b', name: 'Two clerks', include: true, program: 'p', values: { 'resource:Resource 1': '2' }, replications: 10 },
      ],
      programs: [{ id: 'p', name: 'Two queues', model: program }],
    };
    m.scenarios = set;
    const { model } = parseModelFile(serializeModel(m));
    expect(model.scenarios).toEqual(m.scenarios);
    expect(() => parseModelFile(serializeModel({ ...m, scenarios: { ...set, scenarios: [{ ...set.scenarios[0], replications: 0 }] } })))
      .toThrow(ModelFileError);
  });

  it('opens format-1 files (bare model JSON from older versions)', () => {
    const m = sampleModel();
    const { model } = parseModelFile(JSON.stringify(m));
    expect(model).toEqual(m);
  });

  it('fills fields missing from old or hand-written files with defaults', () => {
    const { model } = parseModelFile(JSON.stringify({
      nodes: [{ id: 'p', type: 'Process', position: { x: 1, y: 2 }, config: { name: 'P' } }],
      edges: [],
    }));
    expect(model.nodes[0].config).toMatchObject({ name: 'P', action: 'Seize Delay Release' });
    expect(model.runSetup.replicationLength).toBe(480);
    expect(model.dataModules.resources[0].name).toBe('Resource 1');
  });

  it('old files report in their replication time unit (Base Time Units migration)', () => {
    const old = { nodes: [], edges: [], runSetup: { replications: 1, replicationLength: 8, timeUnit: 'Hours', hoursPerDay: 8 } };
    const { model } = parseModelFile(JSON.stringify(old));
    expect(model.runSetup.baseTimeUnit).toBe('Hours');
    expect(model.runSetup.hoursPerDay).toBe(8);
    expect(model.runSetup.seed).toBe(12345);
  });

  it('repairs connections to missing modules with a warning', () => {
    const m = sampleModel();
    m.edges.push({ id: 'bad', source: 'p', target: 'ghost', sourceHandle: 'out', targetHandle: 'in' });
    const { model, warnings } = parseModelFile(serializeModel(m));
    expect(model.edges.map(e => e.id)).toEqual(['e1', 'e2']);
    expect(warnings).toHaveLength(1);
  });

  it.each([
    ['not JSON', 'hello', /not valid JSON/],
    ['an array', '[]', /does not contain/],
    ['unrelated JSON', '{"foo":1}', /does not contain/],
    ['a newer format', JSON.stringify({ format: 'likearena', formatVersion: 99, model: {} }), /newer version/],
    ['an unknown module type', JSON.stringify({ nodes: [{ id: 'x', type: 'Teleport', position: { x: 0, y: 0 }, config: { name: 'T' } }], edges: [] }), /nodes\.0\.type/],
    ['a missing position', JSON.stringify({ nodes: [{ id: 'x', type: 'Create', config: { name: 'T' } }], edges: [] }), /nodes\.0\.position/],
    ['duplicate ids', JSON.stringify({ nodes: [
      { id: 'x', type: 'Create', position: { x: 0, y: 0 }, config: { name: 'A' } },
      { id: 'x', type: 'Dispose', position: { x: 0, y: 0 }, config: { name: 'B' } },
    ], edges: [] }), /used twice/],
  ])('rejects %s with a clear message', (_label, text, pattern) => {
    expect(() => parseModelFile(text)).toThrow(ModelFileError);
    expect(() => parseModelFile(text)).toThrow(pattern);
  });

  it('suggests a safe file name from the title', () => {
    const m = sampleModel();
    m.metadata.title = 'Bank: Q1/Q2';
    expect(suggestedFileName(m, null)).toBe('Bank Q1 Q2.likearena');
    expect(suggestedFileName(m, 'existing.likearena')).toBe('existing.likearena');
  });
});

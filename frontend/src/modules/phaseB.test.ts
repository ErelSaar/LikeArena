import { describe, it, expect, beforeEach } from 'vitest';
import { useModelStore, selectUndoLabel } from '../store/modelStore';
import { connectionProblem, exitsOf, firstFreeExit } from './exits';
import { formatDist, parseDist } from './distText';
import type { DecideConfig, ProcessConfig, CreateConfig } from './types';

const s = () => useModelStore.getState();

beforeEach(() => s().newModel());

describe('exit points and connection rules', () => {
  it('lists exits per module type', () => {
    expect(exitsOf({ type: 'Dispose', config: { name: 'D', recordEntityStatistics: true } })).toEqual([]);
    expect(exitsOf({ type: 'Separate', config: { name: 'S', type: 'Duplicate Original' } }).map(e => e.id)).toEqual(['original', 'duplicate']);
    const nway: DecideConfig = { name: 'D', type: 'N-Way by Chance', outputs: [{ label: 'A', value: '20' }, { label: 'B', value: '30' }] };
    expect(exitsOf({ type: 'Decide', config: nway }).map(e => e.id)).toEqual(['cond0', 'cond1', 'else']);
  });

  it('allows one connection per exit, none into Create, none to itself', () => {
    const c = s().addNode('Create', { x: 0, y: 0 });
    const d1 = s().addNode('Dispose', { x: 0, y: 0 });
    const d2 = s().addNode('Dispose', { x: 0, y: 0 });
    expect(s().addEdge({ source: c.id, target: d1.id, sourceHandle: 'out', targetHandle: 'in' })).toBeNull();
    expect(s().addEdge({ source: c.id, target: d2.id, sourceHandle: 'out', targetHandle: 'in' })).toMatch(/already connected/);
    const p = s().addNode('Process', { x: 0, y: 0 });
    expect(connectionProblem(s().model, { source: p.id, target: c.id, sourceHandle: 'out' })).toMatch(/no entry point/);
    expect(connectionProblem(s().model, { source: p.id, target: p.id, sourceHandle: 'out' })).toMatch(/itself/);
    expect(s().model.edges).toHaveLength(1);
  });

  it('removes connections from exits that disappear when a Decide changes', () => {
    const dec = s().addNode('Decide', { x: 0, y: 0 });
    const a = s().addNode('Dispose', { x: 0, y: 0 });
    const b = s().addNode('Dispose', { x: 0, y: 0 });
    const cfg: DecideConfig = { name: dec.config.name, type: 'N-Way by Chance', outputs: [{ label: '1', value: '50' }, { label: '2', value: '20' }] };
    s().updateNodeConfig(dec.id, cfg);
    s().addEdge({ source: dec.id, target: a.id, sourceHandle: 'cond1', targetHandle: 'in' });
    s().addEdge({ source: dec.id, target: b.id, sourceHandle: 'else', targetHandle: 'in' });
    s().updateNodeConfig(dec.id, { ...cfg, outputs: [cfg.outputs![0]] });
    expect(s().model.edges.map(e => e.sourceHandle)).toEqual(['else']);
    s().undo();
    expect(s().model.edges).toHaveLength(2);
  });
});

describe('Arena editor behaviour', () => {
  it('Auto-Connect: a new module connects from the selected one in one undo step', () => {
    const c = s().addNode('Create', { x: 0, y: 0 });
    const p = s().addNode('Process', { x: 200, y: 0 }, c.id);
    expect(s().model.edges).toEqual([expect.objectContaining({ source: c.id, target: p.id, sourceHandle: 'out' })]);
    const dec = s().addNode('Decide', { x: 400, y: 0 }, p.id);
    const d1 = s().addNode('Dispose', { x: 600, y: 0 }, dec.id);
    const d2 = s().addNode('Dispose', { x: 600, y: 100 }, dec.id);
    expect(s().model.edges.filter(e => e.source === dec.id).map(e => [e.sourceHandle, e.target])).toEqual([['true', d1.id], ['false', d2.id]]);
    expect(firstFreeExit(s().model, dec)).toBeNull();
    s().undo();
    expect(s().model.edges.some(e => e.target === d2.id)).toBe(false);
  });

  it('a seizing Process adds its resources and queue to the spreadsheets', () => {
    const p = s().addNode('Process', { x: 0, y: 0 });
    expect(s().model.dataModules.queues.map(q => q.name)).toEqual(['Process 1.Queue']);
    const cfg = { ...(p.config as ProcessConfig), name: 'Teller', resources: [{ resourceName: 'Clerk', quantity: 2 }] };
    expect(s().updateNodeConfig(p.id, cfg)).toBeNull();
    expect(s().model.dataModules.resources.map(r => r.name)).toEqual(['Resource 1', 'Clerk']);
    expect(s().model.dataModules.queues.map(q => q.name)).toEqual(['Process 1.Queue', 'Teller.Queue']);
  });

  it('a new entity type in Create is added to the Entity spreadsheet', () => {
    const c = s().addNode('Create', { x: 0, y: 0 });
    s().updateNodeConfig(c.id, { ...(c.config as CreateConfig), entityType: 'Gold' });
    expect(s().model.dataModules.entities.map(e => e.name)).toEqual(['Entity 1', 'Gold']);
  });

  it('rejects a duplicate or empty module name', () => {
    s().addNode('Process', { x: 0, y: 0 });
    const p2 = s().addNode('Process', { x: 0, y: 0 });
    expect(s().updateNodeConfig(p2.id, { ...(p2.config as ProcessConfig), name: 'process 1' })).toMatch(/already used/);
    expect(s().updateNodeConfig(p2.id, { ...(p2.config as ProcessConfig), name: ' ' })).toMatch(/empty/);
    expect(s().model.nodes[1].config.name).toBe('Process 2');
  });

  it('renaming a resource / entity type / schedule updates references', () => {
    const p = s().addNode('Process', { x: 0, y: 0 });
    const c = s().addNode('Create', { x: 0, y: 0 });
    s().updateDataRow('resources', 0, { ...s().model.dataModules.resources[0], name: 'Teller' });
    expect((s().model.nodes.find(n => n.id === p.id)!.config as ProcessConfig).resources[0].resourceName).toBe('Teller');
    s().updateDataRow('entities', 0, { ...s().model.dataModules.entities[0], name: 'Customer' });
    expect((s().model.nodes.find(n => n.id === c.id)!.config as CreateConfig).entityType).toBe('Customer');
    s().addDataRow('schedules', { name: 'Shift', type: 'Capacity', timeUnits: 'Hours', durations: [] });
    s().updateDataRow('resources', 0, { ...s().model.dataModules.resources[0], type: 'Based on Schedule', scheduleName: 'Shift' });
    s().updateDataRow('schedules', 0, { ...s().model.dataModules.schedules[0], name: 'Day Shift' });
    expect(s().model.dataModules.resources[0].scheduleName).toBe('Day Shift');
    s().undo();
    expect(s().model.dataModules.resources[0].scheduleName).toBe('Shift');
  });

  it('aligns and distributes the selection as one step', () => {
    const a = s().addNode('Process', { x: 10, y: 0 });
    const b = s().addNode('Process', { x: 50, y: 100 });
    const c = s().addNode('Process', { x: 400, y: 30 });
    s().setSelection([a.id, b.id, c.id], []);
    s().alignSelection('top');
    expect(s().model.nodes.map(n => n.position.y)).toEqual([0, 0, 0]);
    s().alignSelection('distribute-h');
    expect(s().model.nodes.map(n => n.position.x)).toEqual([10, 205, 400]);
    expect(selectUndoLabel(s())).toBe('Distribute Horizontally');
  });
});

describe('distribution text', () => {
  it('formats and parses Arena distribution expressions', () => {
    expect(formatDist({ type: 'TRIA', min: 1, mode: 2, max: 3 })).toBe('TRIA(1, 2, 3)');
    expect(formatDist({ type: 'Constant', value: 5 })).toBe('5');
    expect(parseDist('norm(10, 2)', 'Hours')).toEqual({ type: 'NORM', mean: 10, stdDev: 2, units: 'Hours' });
    expect(parseDist('7', 'Minutes')).toEqual({ type: 'Constant', value: 7, units: 'Minutes' });
    expect(parseDist('10 * (TNOW - t0)', 'Minutes')).toEqual({ type: 'Expression', expression: '10 * (TNOW - t0)', units: 'Minutes' });
    expect(parseDist('EXPO(a)', 'Minutes').type).toBe('Expression');
    expect(parseDist('Schedule: Peak', 'Minutes')).toEqual({ type: 'Schedule', scheduleName: 'Peak', units: 'Minutes' });
  });
});

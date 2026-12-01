import { describe, it, expect, beforeEach } from 'vitest';
import { useModelStore } from '../store/modelStore';
import { connectionProblem, entriesOf, exitsOf } from './exits';
import { findReferences } from './references';
import type { MatchConfig, SeizeConfig } from './types';

const s = () => useModelStore.getState();
beforeEach(() => s().newModel());

describe('Advanced Process in the editor', () => {
  it('Match has one entry and one exit per matched queue', () => {
    const m = s().addNode('Match', { x: 0, y: 0 });
    expect(entriesOf(m).map(e => e.id)).toEqual(['in1', 'in2']);
    expect(exitsOf(m).map(e => e.id)).toEqual(['out1', 'out2']);
    const cfg: MatchConfig = { ...(m.config as MatchConfig), numberToMatch: '3' };
    s().updateNodeConfig(m.id, cfg);
    expect(entriesOf({ type: 'Match', config: cfg }).map(e => e.id)).toEqual(['in1', 'in2', 'in3']);
  });

  it('connections into a Match need a valid entry; shrinking the Match drops them', () => {
    const a = s().addNode('Create', { x: 0, y: 0 });
    const b = s().addNode('Create', { x: 0, y: 0 });
    const c = s().addNode('Create', { x: 0, y: 0 });
    const m = s().addNode('Match', { x: 0, y: 0 });
    s().updateNodeConfig(m.id, { ...(m.config as MatchConfig), numberToMatch: '3' });
    expect(connectionProblem(s().model, { source: a.id, target: m.id, sourceHandle: 'out', targetHandle: 'in9' })).toMatch(/no such entry/);
    s().addEdge({ source: a.id, target: m.id, sourceHandle: 'out', targetHandle: 'in1' });
    s().addEdge({ source: b.id, target: m.id, sourceHandle: 'out', targetHandle: 'in2' });
    s().addEdge({ source: c.id, target: m.id, sourceHandle: 'out', targetHandle: 'in3' });
    s().updateNodeConfig(m.id, { ...(s().model.nodes[3].config as MatchConfig), numberToMatch: '2' });
    expect(s().model.edges.map(e => e.targetHandle)).toEqual(['in1', 'in2']);
  });

  it('Seize / Release add their resources and Seize its queue', () => {
    const z = s().addNode('Seize', { x: 0, y: 0 });
    s().updateNodeConfig(z.id, { ...(z.config as SeizeConfig), resources: [{ resourceName: 'Doctor', quantity: 1 }] });
    expect(s().model.dataModules.resources.map(r => r.name)).toContain('Doctor');
    expect(s().model.dataModules.queues.map(q => q.name)).toContain('Seize 1.Queue');
    expect(findReferences(s().model, 'resources', 'Doctor')).toEqual(['Seize module "Seize 1"']);
  });

  it('renaming a failure updates the resources that use it', () => {
    s().addDataRow('failures', { name: 'Breakdown', type: 'Time', count: '', upTime: 'EXPO(60)', upTimeUnits: 'Minutes', downTime: '5', downTimeUnits: 'Minutes' });
    s().updateDataRow('resources', 0, { ...s().model.dataModules.resources[0], failures: [{ failureName: 'Breakdown', rule: 'Wait' }] });
    expect(findReferences(s().model, 'failures', 'Breakdown')).toEqual(['Resource "Resource 1"']);
    s().updateDataRow('failures', 0, { ...s().model.dataModules.failures[0], name: 'Jam' });
    expect(s().model.dataModules.resources[0].failures).toEqual([{ failureName: 'Jam', rule: 'Wait' }]);
  });
});

import { describe, it, expect, beforeEach } from 'vitest';
import { useModelStore, selectUndoLabel, selectRedoLabel, MAX_HISTORY } from './modelStore';
import type { ProcessConfig } from '../modules/types';

const s = () => useModelStore.getState();
const names = () => s().model.nodes.map(n => n.config.name);

beforeEach(() => {
  s().newModel();
  useModelStore.setState({ clipboard: null });
});

describe('undo / redo', () => {
  it('can undo the very first action back to the empty model', () => {
    s().addNode('Create', { x: 0, y: 0 });
    expect(s().model.nodes).toHaveLength(1);
    expect(selectUndoLabel(s())).toBe('Add Create 1');
    s().undo();
    expect(s().model.nodes).toHaveLength(0);
    expect(s().isDirty).toBe(false);
    s().redo();
    expect(s().model.nodes).toHaveLength(1);
  });

  it('records a multi-element delete as one step', () => {
    const a = s().addNode('Create', { x: 0, y: 0 });
    const b = s().addNode('Process', { x: 200, y: 0 });
    const c = s().addNode('Dispose', { x: 400, y: 0 });
    s().addEdge({ source: a.id, target: b.id, sourceHandle: 'out', targetHandle: 'in' });
    s().addEdge({ source: b.id, target: c.id, sourceHandle: 'out', targetHandle: 'in' });
    s().setSelection([a.id, b.id], []);
    s().deleteSelection();
    expect(names()).toEqual(['Dispose 1']);
    expect(s().model.edges).toHaveLength(0); // connections of deleted modules go too
    expect(selectUndoLabel(s())).toBe('Delete 2 modules');
    s().undo();
    expect(names()).toEqual(['Create 1', 'Process 1', 'Dispose 1']);
    expect(s().model.edges).toHaveLength(2);
  });

  it('deletes a selected connection on its own', () => {
    const a = s().addNode('Create', { x: 0, y: 0 });
    const b = s().addNode('Dispose', { x: 200, y: 0 });
    s().addEdge({ source: a.id, target: b.id, sourceHandle: 'out', targetHandle: 'in' });
    s().setSelection([], [s().model.edges[0].id]);
    s().deleteSelection();
    expect(s().model.edges).toHaveLength(0);
    expect(s().model.nodes).toHaveLength(2);
    expect(selectUndoLabel(s())).toBe('Delete 1 connection');
  });

  it('records a drag as one step and restores the old position', () => {
    const a = s().addNode('Process', { x: 0, y: 0 });
    s().beginTransaction();
    for (let i = 1; i <= 10; i++) s().moveNodesTransient([{ id: a.id, position: { x: i * 10, y: 0 } }]);
    s().endTransaction('Move module');
    expect(s().past).toHaveLength(2);
    expect(s().model.nodes[0].position).toEqual({ x: 100, y: 0 });
    s().undo();
    expect(s().model.nodes[0].position).toEqual({ x: 0, y: 0 });
  });

  it('a click without movement adds no history step', () => {
    s().addNode('Process', { x: 0, y: 0 });
    s().beginTransaction();
    s().endTransaction('Move module');
    expect(s().past).toHaveLength(1);
  });

  it('undo of a later action does not lose spreadsheet edits', () => {
    s().updateDataRow('resources', 0, { ...s().model.dataModules.resources[0], capacity: 3 });
    s().addNode('Process', { x: 0, y: 0 });
    s().undo(); // undo the Add only
    expect(s().model.dataModules.resources[0].capacity).toBe(3);
    s().undo(); // now the spreadsheet edit
    expect(s().model.dataModules.resources[0].capacity).toBe(1);
  });

  it('undoes Run Setup changes', () => {
    s().updateRunSetupAndMetadata({ ...s().model.runSetup, replications: 5 }, { ...s().model.metadata, title: 'Bank' });
    s().undo();
    expect(s().model.runSetup.replications).toBe(1);
    expect(s().model.metadata.title).toBe('Untitled Model');
  });

  it('clears the redo stack after a new action', () => {
    s().addNode('Create', { x: 0, y: 0 });
    s().undo();
    expect(selectRedoLabel(s())).toBe('Add Create 1');
    s().addNode('Process', { x: 0, y: 0 });
    expect(selectRedoLabel(s())).toBeNull();
  });

  it('is dirty only when different from the saved model', () => {
    s().addNode('Create', { x: 0, y: 0 });
    s().markSaved('m.likearena');
    expect(s().isDirty).toBe(false);
    s().addNode('Dispose', { x: 0, y: 0 });
    expect(s().isDirty).toBe(true);
    s().undo();
    expect(s().isDirty).toBe(false);
    s().undo();
    expect(s().isDirty).toBe(true);
  });

  it('caps the history length', () => {
    for (let i = 0; i < MAX_HISTORY + 20; i++) s().addNode('Process', { x: i, y: 0 });
    expect(s().past).toHaveLength(MAX_HISTORY);
  });

  it('drops selection of elements that an undo removes', () => {
    const a = s().addNode('Create', { x: 0, y: 0 });
    expect(s().selectedNodeIds).toEqual([a.id]);
    s().undo();
    expect(s().selectedNodeIds).toEqual([]);
  });
});

describe('module names', () => {
  it('reuses the lowest free number instead of duplicating', () => {
    s().addNode('Create', { x: 0, y: 0 });
    const c2 = s().addNode('Create', { x: 0, y: 0 });
    s().addNode('Create', { x: 0, y: 0 });
    s().deleteElements([s().model.nodes[0].id], []);
    s().addNode('Create', { x: 0, y: 0 });
    expect(names().sort()).toEqual(['Create 1', 'Create 2', 'Create 3']);
    expect(names()).toContain(c2.config.name);
  });
});

describe('clipboard', () => {
  it('pastes copies with unique names, new ids and internal connections', () => {
    const a = s().addNode('Process', { x: 0, y: 0 });
    const b = s().addNode('Dispose', { x: 200, y: 0 });
    s().addEdge({ source: a.id, target: b.id, sourceHandle: 'out', targetHandle: 'in' });
    s().selectAll();
    expect(s().copySelection()).toBe(true);
    s().paste();
    expect(names()).toEqual(['Process 1', 'Dispose 1', 'Process 2', 'Dispose 2']);
    expect(s().model.edges).toHaveLength(2);
    const pasted = s().model.nodes.slice(2);
    const pastedEdge = s().model.edges[1];
    expect(pastedEdge.source).toBe(pasted[0].id);
    expect(pastedEdge.target).toBe(pasted[1].id);
    expect(pasted[0].position).toEqual({ x: 40, y: 40 });
    expect(s().selectedNodeIds).toEqual(pasted.map(n => n.id));
    expect(selectUndoLabel(s())).toBe('Paste 2 modules');
  });

  it('pasted config is independent of the original', () => {
    const a = s().addNode('Process', { x: 0, y: 0 });
    s().setSelection([a.id], []);
    s().duplicateSelection();
    const copy = s().model.nodes[1];
    s().updateNodeConfig(copy.id, { ...(copy.config as ProcessConfig), resources: [] });
    expect((s().model.nodes[0].config as ProcessConfig).resources).toHaveLength(1);
  });

  it('cut removes the modules and paste puts them back in place', () => {
    const a = s().addNode('Process', { x: 10, y: 20 });
    s().setSelection([a.id], []);
    s().cutSelection();
    expect(s().model.nodes).toHaveLength(0);
    s().paste();
    expect(names()).toEqual(['Process 1']);
    expect(s().model.nodes[0].position).toEqual({ x: 10, y: 20 });
  });

  it('does nothing without a selection', () => {
    expect(s().copySelection()).toBe(false);
    expect(s().paste()).toBe(false);
    expect(s().past).toHaveLength(0);
  });
});

describe('data rows', () => {
  it('adds, edits and deletes rows as undoable steps', () => {
    s().addDataRow('queues', { name: 'Queue 1', type: 'FIFO', shared: false });
    s().deleteDataRow('resources', 0);
    expect(s().model.dataModules.resources).toHaveLength(0);
    expect(selectUndoLabel(s())).toBe('Delete Resource 1');
    s().undo();
    s().undo();
    expect(s().model.dataModules.resources).toHaveLength(1);
    expect(s().model.dataModules.queues).toHaveLength(0);
  });
});

describe('documents', () => {
  it('loading a model resets history and selection', () => {
    s().addNode('Create', { x: 0, y: 0 });
    const m = structuredClone(s().model);
    s().loadModel(m, 'a.likearena');
    expect(s().past).toHaveLength(0);
    expect(s().isDirty).toBe(false);
    expect(s().fileName).toBe('a.likearena');
  });

  it('a recovered model is loaded as modified', () => {
    s().loadModel(structuredClone(s().model), null, { dirty: true });
    expect(s().isDirty).toBe(true);
  });
});

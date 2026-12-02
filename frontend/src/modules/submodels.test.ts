import { describe, it, expect, beforeEach } from 'vitest';
import { useModelStore } from '../store/modelStore';
import { descendants, levelPath, levelView, shownAt, submodelTree } from './submodels';
import { parseModelFile, serializeModel } from '../persistence/modelFile';

const s = () => useModelStore.getState();
beforeEach(() => s().newModel());

/** Create -> Process -> Dispose, connected. */
function chain() {
  const c = s().addNode('Create', { x: 0, y: 0 });
  const p = s().addNode('Process', { x: 200, y: 0 }, c.id);
  const d = s().addNode('Dispose', { x: 400, y: 0 }, p.id);
  return { c: c.id, p: p.id, d: d.id };
}

describe('Submodels', () => {
  it('group modules; connections that cross the boundary are drawn to the Submodel or to To / From markers', () => {
    const { c, p, d } = chain();
    s().setSelection([p], []);
    const sub = s().createSubmodel()!;
    const m = s().model;
    expect(m.nodes.find(n => n.id === sub)!.config.name).toBe('Submodel 1');
    expect(m.edges).toHaveLength(2);                                   // the real connections are unchanged

    const top = levelView(m, null);
    expect(top.nodes.map(n => n.id).sort()).toEqual([c, d, sub].sort());
    expect(top.edges.map(e => [e.source, e.target, e.sourceHandle, e.targetHandle])).toEqual([[c, sub, 'out', 'in'], [sub, d, 'out', 'in']]);
    expect(top.ports).toEqual([]);

    const inside = levelView(m, sub);
    expect(inside.nodes.map(n => n.id)).toEqual([p]);
    expect(inside.ports.map(x => [x.kind, x.label])).toEqual([['from', 'From Create 1 (Top-Level)'], ['to', 'To Dispose 1 (Top-Level)']]);
    expect(inside.edges.map(e => [e.source.split(':')[0], e.target.split(':')[0]])).toEqual([['from', p], [p, 'to']]);
  });

  it('nest: a module deep inside is shown by the Submodel on each level', () => {
    const { p } = chain();
    s().setSelection([p], []);
    const inner = s().createSubmodel()!;
    s().setSelection([inner], []);
    const outer = s().createSubmodel()!;
    const m = s().model;
    expect(shownAt(m, p, null)).toBe(outer);
    expect(shownAt(m, p, outer)).toBe(inner);
    expect(shownAt(m, p, inner)).toBe(p);
    expect(levelPath(m, inner).map(n => n.config.name)).toEqual(['Submodel 2', 'Submodel 1']);
    expect(descendants(m, outer)).toEqual(new Set([inner, p]));
    expect(submodelTree(m).map(([n, depth]) => [n.config.name, depth])).toEqual([['Submodel 2', 0], ['Submodel 1', 1]]);
    expect(levelView(m, outer).ports.map(x => x.label)).toEqual(['From Create 1 (Top-Level)', 'To Dispose 1 (Top-Level)']);
  });

  it('new modules go on the level shown; Select All selects only that level', () => {
    const { p } = chain();
    s().setSelection([p], []);
    const sub = s().createSubmodel()!;
    s().openSubmodel(sub);
    const a = s().addNode('Assign', { x: 0, y: 100 });
    expect(a.submodel).toBe(sub);
    s().selectAll();
    expect(s().selectedNodeIds.sort()).toEqual([p, a.id].sort());
  });

  it('delete, copy and ungroup take the contents along; undo returns to the Top-Level if the Submodel is gone', () => {
    const { p, d } = chain();
    s().setSelection([p, d], []);
    const sub = s().createSubmodel()!;
    s().setSelection([sub], []);
    s().duplicateSelection();
    const copy = s().model.nodes.find(n => n.type === 'Submodel' && n.id !== sub)!;
    expect(descendants(s().model, copy.id).size).toBe(2);
    expect(s().model.edges).toHaveLength(3);                           // the copy keeps its inner connection

    s().deleteElements([copy.id], []);
    expect(s().model.nodes).toHaveLength(4);
    expect(s().model.edges).toHaveLength(2);

    s().openSubmodel(sub);
    s().ungroupSubmodel(sub);
    expect(s().currentSubmodel).toBeNull();
    expect(s().model.nodes.every(n => n.type !== 'Submodel' && n.submodel === undefined)).toBe(true);
    s().openSubmodel(sub);
    expect(s().currentSubmodel).toBeNull();                            // no longer exists
    s().undo();
    s().openSubmodel(sub);
    expect(s().currentSubmodel).toBe(sub);
    while (s().model.nodes.some(n => n.id === sub)) s().undo();        // back to before the Submodel existed
    expect(s().currentSubmodel).toBeNull();
  });

  it('are saved; a module whose Submodel is missing is moved to the Top-Level', () => {
    const { p } = chain();
    s().setSelection([p], []);
    const sub = s().createSubmodel()!;
    const { model } = parseModelFile(serializeModel(s().model));
    expect(model.nodes.find(n => n.id === p)!.submodel).toBe(sub);
    const broken = JSON.parse(serializeModel(s().model));
    broken.model.nodes = broken.model.nodes.filter((n: { id: string }) => n.id !== sub);
    const r = parseModelFile(JSON.stringify(broken));
    expect(r.model.nodes.find(n => n.id === p)!.submodel).toBeUndefined();
    expect(r.warnings).toContain('Moved Process 1 to the Top-Level: its submodel is missing.');
  });
});

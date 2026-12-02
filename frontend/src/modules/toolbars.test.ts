import { describe, it, expect, beforeEach } from 'vitest';
import { useModelStore } from '../store/modelStore';
import { useUIStore } from '../store/uiStore';
import { connectionProblem, exitsOf, entriesOf } from './exits';
import { addAnnotation, applyDrawColor, changeOrder } from '../commands';
import { parseModelFile, serializeModel } from '../persistence/modelFile';
import type { AnnotationConfig } from './types';

const s = () => useModelStore.getState();
const cfg = (i: number) => s().model.nodes[i].config as AnnotationConfig;

beforeEach(() => {
  s().newModel();
  useUIStore.setState({ openDialog: null, drawColors: { line: '#333333', fill: '#ffffff', text: '#000000' } });
});

describe('Animate and Draw objects', () => {
  it('are placed from the toolbar, have no entry or exit points and open their dialog', () => {
    addAnnotation('Clock');
    const clock = s().model.nodes[0];
    expect(clock.type).toBe('Clock');
    expect(exitsOf(clock)).toEqual([]);
    expect(entriesOf(clock)).toEqual([]);
    expect(useUIStore.getState().openDialog).toBe('Clock');
    const p = s().addNode('Process', { x: 0, y: 0 });
    expect(connectionProblem(s().model, { source: p.id, target: clock.id, sourceHandle: 'out' })).toMatch(/no entry point/);
  });

  it('new shapes take the Draw colours; colour buttons recolour the selection (one undo step)', () => {
    useUIStore.getState().setDrawColor('fill', '#ffcc00');
    addAnnotation('Box');
    expect(cfg(0).fill).toBe('#ffcc00');
    s().setSelection([s().model.nodes[0].id], []);
    applyDrawColor('line', '#ff0000');
    expect(cfg(0).stroke).toBe('#ff0000');
    s().undo();
    expect(cfg(0).stroke).toBe('#333333');
  });

  it('Bring to Front / Send to Back change the stacking order', () => {
    addAnnotation('Box');
    s().addNode('Process', { x: 0, y: 0 });
    s().setSelection([s().model.nodes[0].id], []);
    changeOrder(true);
    expect(cfg(0).z).toBe(1);
    changeOrder(false);
    expect(cfg(0).z).toBe(-1);
  });

  it('are saved and reopened with the model', () => {
    addAnnotation('Plot');
    addAnnotation('Text');
    const { model } = parseModelFile(serializeModel(s().model));
    expect(model.nodes.map(n => n.type)).toEqual(['Plot', 'Text']);
    expect((model.nodes[0].config as AnnotationConfig).series).toHaveLength(1);
  });
});

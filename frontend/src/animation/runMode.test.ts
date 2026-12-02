import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useModelStore, isRunLocked } from '../store/modelStore';
import { useRunStore } from '../store/runStore';
import { handleShortcut } from '../hooks/useKeyboardShortcuts';
import { registerViewport } from '../editor/viewportBridge';
import { parseModelFile, serializeModel } from '../persistence/modelFile';

const s = () => useModelStore.getState();

beforeEach(() => {
  useRunStore.getState().reset();
  s().newModel();
});

describe('run mode', () => {
  it('the model cannot be changed while a run is animated', () => {
    s().addNode('Create', { x: 0, y: 0 });
    useRunStore.getState().setStatus('animating');
    expect(isRunLocked()).toBe(true);
    s().addNode('Dispose', { x: 0, y: 0 });
    s().deleteElements([s().model.nodes[0].id], []);
    expect(s().model.nodes.map(n => n.type)).toEqual(['Create']);
    useRunStore.getState().setStatus('complete');
    s().addNode('Dispose', { x: 0, y: 0 });
    expect(s().model.nodes).toHaveLength(2);
  });
});

describe('named views', () => {
  it('are saved with the model, undoable, and shown by their hot key', () => {
    s().commit('Add Named View Haifa', d => { d.views = [{ name: 'Haifa', key: 'h', x: -100, y: 50, zoom: 1.5 }]; });
    const { model } = parseModelFile(serializeModel(s().model));
    expect(model.views).toEqual([{ name: 'Haifa', key: 'h', x: -100, y: 50, zoom: 1.5 }]);

    const set = vi.fn();
    registerViewport({ get: () => ({ x: 0, y: 0, zoom: 1 }), set, zoomIn: vi.fn(), zoomOut: vi.fn(), zoomTo: vi.fn(), fit: vi.fn(), center: () => ({ x: 0, y: 0 }) });
    const e = new KeyboardEvent('keydown', { key: 'H', cancelable: true });
    Object.defineProperty(e, 'target', { value: document.body });
    expect(handleShortcut(e)).toBe(true);
    expect(set).toHaveBeenCalledWith({ x: -100, y: 50, zoom: 1.5 });
    registerViewport(null);

    s().undo();
    expect(s().model.views).toBeUndefined();
  });

  it('of a Submodel show its level, then the saved view', () => {
    vi.useFakeTimers();
    const c = s().addNode('Create', { x: 0, y: 0 });
    s().setSelection([c.id], []);
    const sub = s().createSubmodel()!;
    s().commit('Add Named View Inside', d => { d.views = [{ name: 'Inside', key: 'i', x: 5, y: 6, zoom: 2, submodel: sub }]; });
    const set = vi.fn();
    registerViewport({ get: () => ({ x: 0, y: 0, zoom: 1 }), set, zoomIn: vi.fn(), zoomOut: vi.fn(), zoomTo: vi.fn(), fit: vi.fn(), center: () => ({ x: 0, y: 0 }) });
    const e = new KeyboardEvent('keydown', { key: 'i', cancelable: true });
    Object.defineProperty(e, 'target', { value: document.body });
    expect(handleShortcut(e)).toBe(true);
    expect(s().currentSubmodel).toBe(sub);
    vi.advanceTimersByTime(100);
    expect(set).toHaveBeenCalledWith({ x: 5, y: 6, zoom: 2 });
    registerViewport(null);
    vi.useRealTimers();
  });
});

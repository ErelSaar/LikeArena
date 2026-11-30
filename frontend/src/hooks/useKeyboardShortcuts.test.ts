import { describe, it, expect, beforeEach } from 'vitest';
import { handleShortcut, isEditableTarget } from './useKeyboardShortcuts';
import { useModelStore } from '../store/modelStore';
import { useUIStore } from '../store/uiStore';

const s = () => useModelStore.getState();

function press(key: string, opts: KeyboardEventInit = {}, target: HTMLElement = document.body) {
  const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...opts });
  Object.defineProperty(e, 'target', { value: target });
  const handled = handleShortcut(e);
  return { handled, prevented: e.defaultPrevented };
}

beforeEach(() => {
  s().newModel();
  useUIStore.setState({ openDialog: null, messageBox: null });
});

describe('keyboard shortcuts', () => {
  it('Backspace and Delete delete the selection (macOS uses Backspace)', () => {
    const a = s().addNode('Create', { x: 0, y: 0 });
    const b = s().addNode('Dispose', { x: 0, y: 0 });
    s().setSelection([a.id], []);
    expect(press('Backspace').handled).toBe(true);
    s().setSelection([b.id], []);
    expect(press('Delete').handled).toBe(true);
    expect(s().model.nodes).toHaveLength(0);
  });

  it('Cmd+Z / Ctrl+Z undo, Cmd+Shift+Z / Ctrl+Y redo', () => {
    s().addNode('Create', { x: 0, y: 0 });
    press('z', { metaKey: true });
    expect(s().model.nodes).toHaveLength(0);
    press('z', { metaKey: true, shiftKey: true });
    expect(s().model.nodes).toHaveLength(1);
    press('z', { ctrlKey: true });
    press('y', { ctrlKey: true });
    expect(s().model.nodes).toHaveLength(1);
  });

  it('leaves typing keys alone inside text fields', () => {
    const a = s().addNode('Create', { x: 0, y: 0 });
    s().setSelection([a.id], []);
    const input = document.createElement('input');
    expect(press('Backspace', {}, input).handled).toBe(false);
    expect(press('z', { metaKey: true }, input).handled).toBe(false);
    expect(s().model.nodes).toHaveLength(1);
  });

  it('still intercepts Cmd+S inside a text field so the browser does not save the page', () => {
    // With a dialog open the command itself is skipped; the browser default must still be blocked.
    useUIStore.setState({ openDialog: 'About' });
    const input = document.createElement('input');
    const r = press('s', { metaKey: true }, input);
    expect(r.handled).toBe(true);
    expect(r.prevented).toBe(true);
  });

  it('ignores editing shortcuts while a dialog is open', () => {
    const a = s().addNode('Create', { x: 0, y: 0 });
    s().setSelection([a.id], []);
    useUIStore.setState({ openDialog: 'Create' });
    expect(press('Delete').handled).toBe(false);
    expect(s().model.nodes).toHaveLength(1);
  });

  it('copy / paste / duplicate / select all', () => {
    const a = s().addNode('Process', { x: 0, y: 0 });
    s().setSelection([a.id], []);
    press('c', { metaKey: true });
    press('v', { metaKey: true });
    press('d', { ctrlKey: true });
    expect(s().model.nodes).toHaveLength(3);
    press('a', { metaKey: true });
    expect(s().selectedNodeIds).toHaveLength(3);
  });

  it('classifies editable targets', () => {
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    expect(isEditableTarget(cb)).toBe(false);
    expect(isEditableTarget(document.createElement('textarea'))).toBe(true);
    expect(isEditableTarget(document.createElement('select'))).toBe(true);
    expect(isEditableTarget(document.createElement('div'))).toBe(false);
  });
});

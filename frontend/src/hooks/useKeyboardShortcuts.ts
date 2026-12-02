import { useEffect } from 'react';
import { useUIStore } from '../store/uiStore';
import { useModelStore, isRunLocked } from '../store/modelStore';
import { useRunStore } from '../store/runStore';
import * as cmd from '../commands';
import { setViewport } from '../editor/viewportBridge';
import { helpTopicForDialog, topicForModule } from '../help/helpTopics';

/** True when the key event should be left to a text field (native undo, typing). */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const type = (target as HTMLInputElement).type;
    return !['checkbox', 'radio', 'button', 'submit', 'range', 'color', 'file'].includes(type);
  }
  return false;
}

/**
 * Global editor shortcuts (Arena + macOS conventions). Ctrl and Cmd are
 * interchangeable. Editing shortcuts are ignored while typing in a field or
 * while a dialog is open; file shortcuts always work so the browser's own
 * "Save page" / "Open file" never appears.
 */
export function handleShortcut(e: KeyboardEvent): boolean {
  const ui = useUIStore.getState();
  if (ui.messageBox || ui.issues) return false;

  const mod = e.metaKey || e.ctrlKey;
  const key = e.key.toLowerCase();

  // File commands
  if (mod && !e.altKey) {
    if (key === 's') { e.preventDefault(); if (!ui.openDialog) (e.shiftKey ? cmd.saveModelAs : cmd.saveModel)(); return true; }
    if (key === 'o') { e.preventDefault(); if (!ui.openDialog) cmd.openModel(); return true; }
    if (key === 'n' && e.ctrlKey) { e.preventDefault(); if (!ui.openDialog) cmd.newModel(); return true; }
  }

  // Help (F1): the open module dialog's module, else the one selected module, else the index.
  if (e.key === 'F1' && !mod) {
    e.preventDefault();
    const sel = useModelStore.getState().selectedNodeIds;
    const node = sel.length === 1 ? useModelStore.getState().model.nodes.find(n => n.id === sel[0]) : undefined;
    ui.openHelp(ui.openDialog ? helpTopicForDialog(ui.openDialog) : topicForModule(node?.type));
    return true;
  }

  if (e.key === 'F4' && !mod) {
    e.preventDefault();
    if (!ui.openDialog) cmd.checkModel();
    return true;
  }

  if (e.key === 'F10' && !mod) {
    e.preventDefault();
    if (!ui.openDialog) cmd.stepSimulation();
    return true;
  }

  if (e.key === 'Escape' && useRunStore.getState().status === 'animating') {
    cmd.pauseSimulation();
    return true;
  }

  if (e.key === 'F5' && !mod) {
    e.preventDefault(); // never reload the page (and lose the model) by accident
    if (!ui.openDialog) cmd.runSimulation();
    return true;
  }

  if (ui.openDialog || isEditableTarget(e.target)) return false;

  // Named View hot keys: a single letter / digit shows the saved view (also during a run).
  if (!mod && !e.altKey && e.key.length === 1) {
    const view = (useModelStore.getState().model.views ?? []).find(v => v.key === e.key.toLowerCase());
    if (view) {
      e.preventDefault();
      setViewport(view);
      ui.setStatusMessage(`View: ${view.name}`);
      return true;
    }
  }

  // While a run is animated only view and run keys work (Arena: End the run to edit).
  if (isRunLocked()) {
    if (mod || e.key === 'Delete' || e.key === 'Backspace') {
      ui.setStatusMessage('The model cannot be edited during a run. Press End to edit.');
      return true;
    }
  }

  if (mod && !e.altKey) {
    if (key === 'z' && !e.shiftKey) { e.preventDefault(); cmd.undo(); return true; }
    if ((key === 'z' && e.shiftKey) || key === 'y') { e.preventDefault(); cmd.redo(); return true; }
    if (key === 'a') { e.preventDefault(); cmd.selectAll(); return true; }
    if (key === 'c') { e.preventDefault(); cmd.copy(); return true; }
    if (key === 'x') { e.preventDefault(); cmd.cut(); return true; }
    if (key === 'v') { e.preventDefault(); cmd.paste(); return true; }
    if (key === 'd') { e.preventDefault(); cmd.duplicate(); return true; }
    return false;
  }

  if (e.key === 'Delete' || e.key === 'Backspace') {
    const s = useModelStore.getState();
    if (s.selectedNodeIds.length || s.selectedEdgeIds.length) {
      e.preventDefault();
      cmd.deleteSelection();
      return true;
    }
    return false;
  }
  if (e.key === 'Escape') { useModelStore.getState().clearSelection(); return true; }
  if (e.key === 'Enter' && e.altKey) { e.preventDefault(); cmd.openProperties(); return true; }
  return false;
}

export function useKeyboardShortcuts() {
  useEffect(() => {
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, []);
}

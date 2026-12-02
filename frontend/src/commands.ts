// Application commands. Menus, toolbars, keyboard shortcuts and context menus
// all call these, so every entry point behaves identically.

import { useModelStore } from './store/modelStore';
import { useUIStore, type DialogType } from './store/uiStore';
import { useRunStore, type RunIssue, type SimResults, type SimEvent } from './store/runStore';
import * as anim from './animation/controller';
import { parseModelFile, serializeModel, suggestedFileName, ModelFileError } from './persistence/modelFile';
import {
  supportsFileSystemAccess, getCurrentHandle, setCurrentHandle,
  pickSaveHandle, writeToHandle, downloadText, pickOpenFile, readHandle, type OpenedFile,
} from './persistence/fileAccess';
import {
  addRecentFile, clearAutosave, getRecentHandle, removeRecentFile, readAutosave,
} from './persistence/session';

const model = () => useModelStore.getState();
const ui = () => useUIStore.getState();
const status = (msg: string) => ui().setStatusMessage(msg);

function documentName(): string {
  const s = model();
  return s.fileName ?? (s.model.metadata.title || 'Untitled Model');
}

async function showError(title: string, message: string) {
  await ui().showMessageBox({ title, message, buttons: ['OK'], icon: 'error' });
}

// --- File ---------------------------------------------------------------------

async function writeDocument(saveAs: boolean): Promise<boolean> {
  const s = model();
  const text = serializeModel(s.model);
  const suggested = suggestedFileName(s.model, s.fileName);

  if (!supportsFileSystemAccess()) {
    downloadText(suggested, text);
    model().markSaved(suggested);
    status(`Saved "${suggested}" to your Downloads folder.`);
    return true;
  }

  let handle = saveAs ? null : getCurrentHandle();
  if (!handle) {
    handle = await pickSaveHandle(suggested);
    if (!handle) { status('Save cancelled.'); return false; }
  }
  try {
    await writeToHandle(handle, text);
  } catch (e) {
    await showError('Save Failed', `Could not save "${handle.name}".\n\n${e instanceof Error ? e.message : String(e)}`);
    return false;
  }
  setCurrentHandle(handle);
  model().markSaved(handle.name);
  addRecentFile(handle).catch(() => undefined);
  status(`Saved "${handle.name}".`);
  return true;
}

export const saveModel = () => writeDocument(false);
export const saveModelAs = () => writeDocument(true);

/**
 * If there are unsaved changes, asks "Save changes?" like Arena.
 * Resolves true when it is OK to discard/replace the current document.
 */
export async function confirmDiscardChanges(): Promise<boolean> {
  if (!model().isDirty) return true;
  const answer = await ui().showMessageBox({
    title: 'LikeArena',
    message: `Save changes to "${documentName()}"?`,
    buttons: ['Save', "Don't Save", 'Cancel'],
    icon: 'question',
  });
  if (answer === 'Save') return saveModel();
  return answer === "Don't Save";
}

export async function newModel(): Promise<void> {
  if (!(await confirmDiscardChanges())) return;
  model().newModel();
  setCurrentHandle(null);
  await clearAutosave();
  status('New model created.');
}

function loadOpenedFile(opened: OpenedFile): boolean {
  let parsed;
  try {
    parsed = parseModelFile(opened.text);
  } catch (e) {
    const msg = e instanceof ModelFileError ? e.message : String(e);
    showError('Open Failed', `"${opened.name}" could not be opened.\n\n${msg}`);
    return false;
  }
  model().loadModel(parsed.model, opened.name);
  setCurrentHandle(opened.handle);
  if (opened.handle) addRecentFile(opened.handle).catch(() => undefined);
  clearAutosave();
  status(parsed.warnings.length
    ? `Opened "${opened.name}" with ${parsed.warnings.length} repair(s): ${parsed.warnings.join(' ')}`
    : `Opened "${opened.name}".`);
  return true;
}

export async function openModel(): Promise<void> {
  if (!(await confirmDiscardChanges())) return;
  let opened: OpenedFile | null;
  try {
    opened = await pickOpenFile();
  } catch (e) {
    await showError('Open Failed', e instanceof Error ? e.message : String(e));
    return;
  }
  if (opened) loadOpenedFile(opened);
}

export async function openRecentFile(index: number): Promise<void> {
  const handle = await getRecentHandle(index);
  if (!handle) return;
  if (!(await confirmDiscardChanges())) return;
  try {
    loadOpenedFile(await readHandle(handle));
  } catch (e) {
    await removeRecentFile(index);
    await showError('Open Failed', `"${handle.name}" could not be opened and was removed from the recent files list.\n\n${e instanceof Error ? e.message : String(e)}`);
  }
}

let recoveryOffered = false;

/** On start-up: offers to restore work that was never saved (crash / closed tab). */
export async function offerRecovery(): Promise<void> {
  // Once per page load (React StrictMode runs mount effects twice in dev).
  if (recoveryOffered) return;
  recoveryOffered = true;
  const rec = await readAutosave();
  if (!rec) return;
  let parsed;
  try {
    parsed = parseModelFile(JSON.stringify(rec.model));
  } catch {
    await clearAutosave();
    return;
  }
  const when = new Date(rec.savedAt).toLocaleString();
  const answer = await ui().showMessageBox({
    title: 'Recover Unsaved Model',
    message: `LikeArena found unsaved changes to "${rec.fileName ?? (parsed.model.metadata.title || 'Untitled Model')}" from ${when}.\n\nDo you want to recover them?`,
    buttons: ['Recover', 'Discard'],
    icon: 'question',
  });
  if (answer === 'Recover') {
    model().loadModel(parsed.model, rec.fileName, { dirty: true });
    setCurrentHandle(rec.handle ?? null);
    status('Unsaved changes recovered. Save to keep them.');
  } else {
    await clearAutosave();
  }
}

// --- Edit -----------------------------------------------------------------------

export function undo() {
  const label = model().past.at(-1)?.label;
  if (!label) return;
  model().undo();
  status(`Undo: ${label}`);
}

export function redo() {
  const label = model().future.at(-1)?.label;
  if (!label) return;
  model().redo();
  status(`Redo: ${label}`);
}

export function deleteSelection() {
  const s = model();
  if (!s.selectedNodeIds.length && !s.selectedEdgeIds.length) return;
  s.deleteSelection();
  status(model().past.at(-1)?.label ?? 'Deleted.');
}

export function cut() {
  if (model().cutSelection()) status(model().past.at(-1)?.label ?? 'Cut.');
}

export function copy() {
  const n = model().selectedNodeIds.length;
  if (model().copySelection()) status(`Copied ${n} module${n === 1 ? '' : 's'}.`);
}

export function paste() {
  if (model().paste()) status(model().past.at(-1)?.label ?? 'Pasted.');
}

export function duplicate() {
  if (model().duplicateSelection()) status(model().past.at(-1)?.label ?? 'Duplicated.');
}

export function selectAll() {
  model().selectAll();
}

export function openProperties(nodeId?: string) {
  const id = nodeId ?? model().selectedNodeIds[0];
  const node = model().model.nodes.find(n => n.id === id);
  if (node) ui().openModuleDialog(node.type as DialogType, node.id);
}

// --- Run ---------------------------------------------------------------------------


/** Checks the model on the server and runs all replications. Resolves true on success. */
async function computeRun(): Promise<boolean> {
  const run = useRunStore.getState();
  if (run.status === 'running') return false;
  const doc = model().model;
  if (doc.nodes.length === 0) {
    status('No modules on the canvas. Add modules before running.');
    return false;
  }
  run.startRun();
  status('Checking model and running simulation...');
  let response: Response;
  try {
    response = await fetch('/api/simulate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: doc }),
    });
  } catch {
    const msg = 'The simulation server is not reachable. Start the backend (cd backend && .venv/bin/uvicorn app.main:app) and try again.';
    useRunStore.getState().failRun(msg, []);
    status(msg);
    await showError('Run', msg);
    return false;
  }

  let body: unknown = null;
  try { body = await response.json(); } catch { /* non-JSON error page */ }

  if (!response.ok) {
    const detail = (body as { detail?: unknown } | null)?.detail;
    let message = `The simulation failed (HTTP ${response.status}).`;
    let errors: RunIssue[] = [];
    let warnings: RunIssue[] = [];
    if (detail && typeof detail === 'object' && 'errors' in detail) {
      const d = detail as { message: string; errors: RunIssue[]; warnings?: RunIssue[] };
      message = d.message;
      errors = d.errors;
      warnings = d.warnings ?? [];
    } else if (typeof detail === 'string') {
      message = detail;
    }
    useRunStore.getState().failRun(message, errors, warnings);
    status(message);
    if (errors.length || warnings.length) {
      ui().showIssues({ title: 'Errors/Warnings', summary: message, items: [...errors, ...warnings] });
    } else {
      await showError('Run', message);
    }
    return false;
  }

  const result = body as { results: SimResults; events: SimEvent[]; warnings?: RunIssue[]; eventsTruncated?: boolean };
  const warnings = result.warnings ?? [];
  useRunStore.getState().finishRun(result.results, result.events ?? [], warnings, documentName(), !!result.eventsTruncated);
  anim.load(result.events ?? [], doc, result.results.endTimes[0] ?? 0, () => { void onRunFinished(); });
  // Default speed: replication 1 plays in about a minute.
  const end = result.results.endTimes[0] ?? 0;
  if (end > 0) useRunStore.getState().setSpeed(Math.max(0.01, end / 60));
  return true;
}

async function onRunFinished(): Promise<void> {
  const r = useRunStore.getState();
  if (!r.results) return;
  const n = r.results.replications;
  const nw = r.warnings.length;
  status(`Simulation complete: ${n} replication${n === 1 ? '' : 's'}.${nw ? ` ${nw} warning(s) — see the report.` : ''}`);
  const truncated = r.eventsTruncated
    ? '\n\nThe animation showed only the first part of replication 1 (the event log is limited); the results cover the whole run.'
    : '';
  const answer = await ui().showMessageBox({
    title: 'LikeArena',
    message: `The simulation has run to completion.${truncated}\n\nWould you like to see the results?`,
    buttons: ['Yes', 'No'],
    icon: 'question',
  });
  if (answer === 'Yes') useRunStore.getState().setReportOpen(true);
}

const isAnimating = () => ['animating', 'paused'].includes(useRunStore.getState().status);

/** Run > Go (F5): runs the model and animates replication 1; resumes a paused run. */
export async function runSimulation(): Promise<void> {
  const st = useRunStore.getState().status;
  if (st === 'paused') { anim.play(); status('Running…'); return; }
  if (st === 'animating' || st === 'running') return;
  if (await computeRun()) { anim.play(); status('Animating replication 1…'); }
}

/** Run > Step (F10): advances the animation to the next event. */
export async function stepSimulation(): Promise<void> {
  const st = useRunStore.getState().status;
  if (st === 'running') return;
  if (!isAnimating() && !(await computeRun())) return;
  anim.step();
  status(`Step: T = ${anim.currentAnimTime().toFixed(2)}`);
}

/** Run > Pause (Esc while running). */
export function pauseSimulation(): void {
  if (useRunStore.getState().status !== 'animating') return;
  anim.pause();
  status(`Paused at T = ${anim.currentAnimTime().toFixed(2)}. Go (F5) continues, Step (F10) advances one event.`);
}

/** Run > Fast-Forward: finishes the run without animating the rest. */
export async function fastForward(): Promise<void> {
  const st = useRunStore.getState().status;
  if (st === 'running') return;
  if (!isAnimating() && !(await computeRun())) return;
  anim.fastForward();
}

/** Run > End: stops the animation; the model can be edited again. Results stay available. */
export function endSimulation(): void {
  const r = useRunStore.getState();
  if (r.status === 'running') return;
  anim.stop();
  r.setStatus(r.results ? 'complete' : 'idle');
  status('Run ended.');
}

export function showReport() {
  if (useRunStore.getState().results) useRunStore.getState().setReportOpen(true);
}

/** Run > Check Model (F4): lists every error and warning without running. */
export async function checkModel(): Promise<void> {
  const doc = model().model;
  let body: { valid: boolean; errors: RunIssue[]; warnings: RunIssue[] };
  try {
    const r = await fetch('/api/validate', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: doc }),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    body = await r.json();
  } catch {
    await showError('Check Model', 'The simulation server is not reachable, so the model could not be checked.');
    return;
  }
  const items = [...body.errors, ...body.warnings];
  if (!items.length) {
    status('No errors or warnings in model.');
    await ui().showMessageBox({ title: 'Check Model', message: 'No errors or warnings in model.', buttons: ['OK'], icon: 'info' });
    return;
  }
  const ne = body.errors.length, nw = body.warnings.length;
  const summary = `${ne} error${ne === 1 ? '' : 's'}, ${nw} warning${nw === 1 ? '' : 's'}.`;
  status(`Check Model: ${summary}`);
  ui().showIssues({ title: 'Errors/Warnings', summary, items });
}

export function align(mode: import('./store/modelStore').AlignMode) {
  const n = model().selectedNodeIds.length;
  if (n < 2) { status('Select two or more modules to align or distribute.'); return; }
  model().alignSelection(mode);
  status(model().past.at(-1)?.label ?? '');
}

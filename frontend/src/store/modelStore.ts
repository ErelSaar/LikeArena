import { create } from 'zustand';
import { produce, type Draft } from 'immer';
import { v4 as uuidv4 } from 'uuid';
import type {
  ArenaModel, ArenaNode, ArenaEdge, ModuleType, ModuleConfig,
  DataModules, RunSetup, ModelMetadata,
} from '../modules/types';
import {
  defaultModel, defaultCreate, defaultDispose, defaultProcess,
  defaultDecide, defaultBatch, defaultSeparate, defaultAssign, defaultRecord,
} from '../modules/defaults';
import { nextNumberedName, uniqueCopyName } from '../modules/naming';
import type { DataKind } from '../modules/references';

// ---------------------------------------------------------------------------
// History model
//
// The model is an immutable (immer-produced) value. Every user action that
// changes it goes through `commit(label, recipe)`, which pushes the previous
// model onto `past` as ONE undo step. Because immer shares unchanged subtrees,
// a history entry costs only the changed path, not a deep copy.
//
// Continuous gestures (dragging modules) use a transaction: `beginTransaction`
// remembers the model, transient updates change it without touching history,
// and `endTransaction(label)` records one step for the whole gesture.
//
// `isDirty` is `model !== savedModel`, so undoing back to the saved state
// clears the modified flag, as in Arena.
// ---------------------------------------------------------------------------

export interface HistoryEntry {
  model: ArenaModel;
  label: string;
}

export interface ClipboardData {
  nodes: ArenaNode[];
  edges: ArenaEdge[];
}

export type DataRow = DataModules[DataKind][number];

export const MAX_HISTORY = 100;
const PASTE_OFFSET = 40;

interface ModelState {
  model: ArenaModel;
  savedModel: ArenaModel;
  isDirty: boolean;
  /** File name of the open document (null = never saved). */
  fileName: string | null;
  past: HistoryEntry[];
  future: HistoryEntry[];
  selectedNodeIds: string[];
  selectedEdgeIds: string[];
  clipboard: ClipboardData | null;
  pasteCount: number;
  txBase: ArenaModel | null;
  /** Increments whenever a different document is loaded or created. */
  documentId: number;

  // Generic mutation primitives
  commit: (label: string, recipe: (draft: Draft<ArenaModel>) => void) => void;
  beginTransaction: () => void;
  applyTransient: (recipe: (draft: Draft<ArenaModel>) => void) => void;
  endTransaction: (label: string) => void;

  // Flowchart
  addNode: (type: ModuleType, position: { x: number; y: number }) => ArenaNode;
  updateNodeConfig: (id: string, config: ModuleConfig) => void;
  moveNodesTransient: (moves: { id: string; position: { x: number; y: number } }[]) => void;
  addEdge: (edge: Omit<ArenaEdge, 'id'>) => void;
  deleteElements: (nodeIds: string[], edgeIds: string[]) => void;
  deleteSelection: () => void;

  // Data modules (spreadsheet)
  addDataRow: (kind: DataKind, row: DataRow) => void;
  updateDataRow: (kind: DataKind, index: number, row: DataRow) => void;
  deleteDataRow: (kind: DataKind, index: number) => void;

  // Run setup / metadata
  updateRunSetupAndMetadata: (runSetup: RunSetup, metadata: ModelMetadata) => void;

  // Selection
  setSelection: (nodeIds: string[], edgeIds: string[]) => void;
  applySelectionChanges: (kind: 'node' | 'edge', changes: { id: string; selected: boolean }[]) => void;
  selectAll: () => void;
  clearSelection: () => void;

  // Clipboard
  copySelection: () => boolean;
  cutSelection: () => boolean;
  paste: () => boolean;
  duplicateSelection: () => boolean;

  // Undo / Redo
  undo: () => void;
  redo: () => void;

  // Documents
  loadModel: (model: ArenaModel, fileName?: string | null, opts?: { dirty?: boolean }) => void;
  newModel: () => void;
  markSaved: (fileName?: string | null) => void;
}

function makeDefaultConfig(type: ModuleType, name: string): ModuleConfig {
  switch (type) {
    case 'Create': return { ...defaultCreate(), name };
    case 'Dispose': return { ...defaultDispose(), name };
    case 'Process': return { ...defaultProcess(), name };
    case 'Decide': return { ...defaultDecide(), name };
    case 'Batch': return { ...defaultBatch(), name };
    case 'Separate': return { ...defaultSeparate(), name };
    case 'Assign': return { ...defaultAssign(), name };
    case 'Record': return { ...defaultRecord(), name };
  }
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

function describeDelete(nNodes: number, nEdges: number): string {
  if (nNodes && nEdges) return `Delete ${plural(nNodes, 'module')} and ${plural(nEdges, 'connection')}`;
  if (nNodes) return `Delete ${plural(nNodes, 'module')}`;
  return `Delete ${plural(nEdges, 'connection')}`;
}

/** Keep only ids that still exist in the model. */
function pruneSelection(model: ArenaModel, nodeIds: string[], edgeIds: string[]) {
  const n = new Set(model.nodes.map(x => x.id));
  const e = new Set(model.edges.map(x => x.id));
  return {
    selectedNodeIds: nodeIds.filter(id => n.has(id)),
    selectedEdgeIds: edgeIds.filter(id => e.has(id)),
  };
}

let documentCounter = 0;

function freshDocumentState(model: ArenaModel, fileName: string | null) {
  return {
    documentId: ++documentCounter,
    model,
    savedModel: model,
    isDirty: false,
    fileName,
    past: [] as HistoryEntry[],
    future: [] as HistoryEntry[],
    selectedNodeIds: [] as string[],
    selectedEdgeIds: [] as string[],
    pasteCount: 0,
    txBase: null,
  };
}

export const useModelStore = create<ModelState>()((set, get) => {
  /** Close an open transaction (if any) so the next step starts clean. */
  const flushTransaction = (label = 'Move') => {
    if (get().txBase) get().endTransaction(label);
  };

  const pasteFrom = (clip: ClipboardData, label: string) => {
    const s = get();
    const offset = PASTE_OFFSET * (s.pasteCount + 1);
    const idMap = new Map<string, string>();
    const taken = s.model.nodes.map(n => n.config.name);
    const newNodes: ArenaNode[] = clip.nodes.map(n => {
      const id = uuidv4();
      idMap.set(n.id, id);
      const name = uniqueCopyName(n.config.name, taken);
      taken.push(name);
      return {
        ...n,
        id,
        position: { x: n.position.x + offset, y: n.position.y + offset },
        config: { ...structuredClone(n.config), name } as ModuleConfig,
      };
    });
    const newEdges: ArenaEdge[] = clip.edges.map(e => ({
      ...e,
      id: uuidv4(),
      source: idMap.get(e.source)!,
      target: idMap.get(e.target)!,
    }));
    get().commit(label, d => {
      d.nodes.push(...newNodes);
      d.edges.push(...newEdges);
    });
    set({
      selectedNodeIds: newNodes.map(n => n.id),
      selectedEdgeIds: newEdges.map(e => e.id),
      pasteCount: s.pasteCount + 1,
    });
  };

  const selectionToClipboard = (): ClipboardData | null => {
    const s = get();
    if (s.selectedNodeIds.length === 0) return null;
    const ids = new Set(s.selectedNodeIds);
    return {
      nodes: structuredClone(s.model.nodes.filter(n => ids.has(n.id))),
      edges: structuredClone(s.model.edges.filter(e => ids.has(e.source) && ids.has(e.target))),
    };
  };

  return {
    ...freshDocumentState(defaultModel(), null),
    clipboard: null,

    commit: (label, recipe) => {
      flushTransaction();
      const s = get();
      const next = produce(s.model, recipe);
      if (next === s.model) return;
      set({
        model: next,
        isDirty: next !== s.savedModel,
        past: [...s.past, { model: s.model, label }].slice(-MAX_HISTORY),
        future: [],
      });
    },

    beginTransaction: () => {
      flushTransaction();
      set({ txBase: get().model });
    },

    applyTransient: (recipe) => {
      const s = get();
      const next = produce(s.model, recipe);
      if (next === s.model) return;
      set({ model: next, isDirty: next !== s.savedModel });
    },

    endTransaction: (label) => {
      const s = get();
      const base = s.txBase;
      if (!base) return;
      if (base === s.model) { set({ txBase: null }); return; }
      set({
        txBase: null,
        past: [...s.past, { model: base, label }].slice(-MAX_HISTORY),
        future: [],
      });
    },

    addNode: (type, position) => {
      const name = nextNumberedName(type, get().model.nodes.map(n => n.config.name));
      const node: ArenaNode = { id: uuidv4(), type, position, config: makeDefaultConfig(type, name) };
      get().commit(`Add ${name}`, d => { d.nodes.push(node as Draft<ArenaNode>); });
      set({ selectedNodeIds: [node.id], selectedEdgeIds: [] });
      return node;
    },

    updateNodeConfig: (id, config) => {
      get().commit(`Edit ${config.name}`, d => {
        const node = d.nodes.find(n => n.id === id);
        if (node) node.config = config as Draft<ModuleConfig>;
      });
    },

    moveNodesTransient: (moves) => {
      const s = get();
      // Any move outside an explicit transaction (e.g. keyboard nudge) is still
      // recorded as a single step.
      const standalone = !s.txBase;
      if (standalone) get().beginTransaction();
      get().applyTransient(d => {
        for (const m of moves) {
          const node = d.nodes.find(n => n.id === m.id);
          if (node && (node.position.x !== m.position.x || node.position.y !== m.position.y)) {
            node.position = { x: m.position.x, y: m.position.y };
          }
        }
      });
      if (standalone) get().endTransaction(moves.length > 1 ? `Move ${plural(moves.length, 'module')}` : 'Move module');
    },

    addEdge: (edge) => {
      get().commit('Connect', d => { d.edges.push({ ...edge, id: uuidv4() }); });
    },

    deleteElements: (nodeIds, edgeIds) => {
      const s = get();
      const nodeSet = new Set(nodeIds.filter(id => s.model.nodes.some(n => n.id === id)));
      const edgeSet = new Set(edgeIds.filter(id => s.model.edges.some(e => e.id === id)));
      if (nodeSet.size === 0 && edgeSet.size === 0) return;
      get().commit(describeDelete(nodeSet.size, edgeSet.size), d => {
        d.nodes = d.nodes.filter(n => !nodeSet.has(n.id));
        d.edges = d.edges.filter(e => !edgeSet.has(e.id) && !nodeSet.has(e.source) && !nodeSet.has(e.target));
      });
      set(pruneSelection(get().model, get().selectedNodeIds, get().selectedEdgeIds));
    },

    deleteSelection: () => {
      const s = get();
      s.deleteElements(s.selectedNodeIds, s.selectedEdgeIds);
    },

    addDataRow: (kind, row) => {
      get().commit(`Add ${row.name}`, d => { (d.dataModules[kind] as DataRow[]).push(row); });
    },

    updateDataRow: (kind, index, row) => {
      get().commit(`Edit ${row.name}`, d => { (d.dataModules[kind] as DataRow[])[index] = row; });
    },

    deleteDataRow: (kind, index) => {
      const row = get().model.dataModules[kind][index];
      if (!row) return;
      get().commit(`Delete ${row.name}`, d => { d.dataModules[kind].splice(index, 1); });
    },

    updateRunSetupAndMetadata: (runSetup, metadata) => {
      get().commit('Edit Run Setup', d => {
        d.runSetup = runSetup;
        d.metadata = metadata;
      });
    },

    setSelection: (nodeIds, edgeIds) => set(pruneSelection(get().model, nodeIds, edgeIds)),

    applySelectionChanges: (kind, changes) => {
      const key = kind === 'node' ? 'selectedNodeIds' : 'selectedEdgeIds';
      const current = new Set(get()[key]);
      for (const c of changes) {
        if (c.selected) current.add(c.id); else current.delete(c.id);
      }
      set({ [key]: [...current] } as Pick<ModelState, typeof key>);
    },

    selectAll: () => {
      const m = get().model;
      set({ selectedNodeIds: m.nodes.map(n => n.id), selectedEdgeIds: m.edges.map(e => e.id) });
    },

    clearSelection: () => set({ selectedNodeIds: [], selectedEdgeIds: [] }),

    copySelection: () => {
      const clip = selectionToClipboard();
      if (!clip) return false;
      set({ clipboard: clip, pasteCount: 0 });
      return true;
    },

    cutSelection: () => {
      const clip = selectionToClipboard();
      if (!clip) return false;
      set({ clipboard: clip, pasteCount: -1 }); // first paste lands in place
      const s = get();
      get().commit(`Cut ${plural(clip.nodes.length, 'module')}`, d => {
        const ids = new Set(s.selectedNodeIds);
        d.nodes = d.nodes.filter(n => !ids.has(n.id));
        d.edges = d.edges.filter(e => !ids.has(e.source) && !ids.has(e.target));
      });
      set({ selectedNodeIds: [], selectedEdgeIds: [] });
      return true;
    },

    paste: () => {
      const clip = get().clipboard;
      if (!clip || clip.nodes.length === 0) return false;
      pasteFrom(clip, `Paste ${plural(clip.nodes.length, 'module')}`);
      return true;
    },

    duplicateSelection: () => {
      const clip = selectionToClipboard();
      if (!clip) return false;
      set({ pasteCount: 0 });
      pasteFrom(clip, `Duplicate ${plural(clip.nodes.length, 'module')}`);
      set({ pasteCount: 0 });
      return true;
    },

    undo: () => {
      flushTransaction();
      const s = get();
      const entry = s.past[s.past.length - 1];
      if (!entry) return;
      set({
        model: entry.model,
        isDirty: entry.model !== s.savedModel,
        past: s.past.slice(0, -1),
        future: [...s.future, { model: s.model, label: entry.label }],
        ...pruneSelection(entry.model, s.selectedNodeIds, s.selectedEdgeIds),
      });
    },

    redo: () => {
      flushTransaction();
      const s = get();
      const entry = s.future[s.future.length - 1];
      if (!entry) return;
      set({
        model: entry.model,
        isDirty: entry.model !== s.savedModel,
        past: [...s.past, { model: s.model, label: entry.label }],
        future: s.future.slice(0, -1),
        ...pruneSelection(entry.model, s.selectedNodeIds, s.selectedEdgeIds),
      });
    },

    loadModel: (model, fileName = null, opts) => {
      set({
        ...freshDocumentState(model, fileName),
        // A recovered (autosaved) model is loaded as modified: it was never
        // written to its file.
        ...(opts?.dirty ? { savedModel: defaultModel(), isDirty: true } : {}),
      });
    },

    newModel: () => set(freshDocumentState(defaultModel(), null)),

    markSaved: (fileName) => {
      const s = get();
      set({ savedModel: s.model, isDirty: false, fileName: fileName === undefined ? s.fileName : fileName });
    },
  };
});

/** Label of the step that Undo would revert, or null. */
export const selectUndoLabel = (s: ModelState) => s.past[s.past.length - 1]?.label ?? null;
/** Label of the step that Redo would re-apply, or null. */
export const selectRedoLabel = (s: ModelState) => s.future[s.future.length - 1]?.label ?? null;

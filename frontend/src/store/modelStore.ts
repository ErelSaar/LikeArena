import { create } from 'zustand';
import { produce, type Draft } from 'immer';
import { v4 as uuidv4 } from 'uuid';
import type {
  ArenaModel, ArenaNode, ArenaEdge, ModuleType, ModuleConfig,
  DataModules, RunSetup, ModelMetadata,
} from '../modules/types';
import { defaultModel, defaultConfigFor } from '../modules/defaults';
import { nextNumberedName, uniqueCopyName } from '../modules/naming';
import { connectionProblem, entriesOf, exitsOf, firstFreeExit, nodeSize } from '../modules/exits';
import type { ProcessConfig, CreateConfig, BatchConfig, ResourceData, QueueData } from '../modules/types';
import type { DataKind } from '../modules/references';
import { useRunStore } from './runStore';
import { levelOf, withDescendants, type Level } from '../modules/submodels';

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

export type AlignMode = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom' | 'distribute-h' | 'distribute-v';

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

  /** Level shown on the canvas: a Submodel's id, or null for the Top-Level (not saved, not undone). */
  currentSubmodel: Level;
  /** Shows a Submodel's contents (null = Top-Level). */
  openSubmodel: (id: Level) => void;
  /** Puts the selected modules into a new Submodel on the current level; returns its id. */
  createSubmodel: () => string | null;
  /** Moves a Submodel's contents to its parent level and removes the Submodel. */
  ungroupSubmodel: (id: string) => void;

  // Flowchart
  /** Adds a module; with `connectFrom` it is connected in the same undo step (Auto-Connect). */
  addNode: (type: ModuleType, position: { x: number; y: number }, connectFrom?: string | null) => ArenaNode;
  /** Returns an error message (and changes nothing) when the new name is already used. */
  updateNodeConfig: (id: string, config: ModuleConfig) => string | null;
  moveNodesTransient: (moves: { id: string; position: { x: number; y: number } }[]) => void;
  /** Returns an error message when Arena's connection rules forbid it. */
  addEdge: (edge: Omit<ArenaEdge, 'id'>) => string | null;
  alignSelection: (mode: AlignMode) => void;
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
  const cfg = { ...defaultConfigFor(type), name } as ModuleConfig;
  // A new Station defines a station of the same name.
  if (type === 'Station') (cfg as { stationName: string }).stationName = name;
  return cfg;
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

/** Arena adds the resources and queue a seizing Process uses to the data modules automatically. */
function ensureProcessData(d: Draft<ArenaModel>, cfg: ProcessConfig) {
  if (!cfg.action.startsWith('Seize') && !cfg.action.endsWith('Release')) return;
  for (const r of cfg.resources) {
    const name = r.resourceName.trim();
    if (name && !d.dataModules.resources.some(x => x.name.toLowerCase() === name.toLowerCase())) {
      const res: ResourceData = { name, type: 'Fixed Capacity', capacity: 1, costPerBusy: 0, costPerHour: 0, costPerUse: 0 };
      d.dataModules.resources.push(res);
    }
  }
  if (cfg.action.startsWith('Seize')) {
    const q = `${cfg.name}.Queue`;
    if (!d.dataModules.queues.some(x => x.name.toLowerCase() === q.toLowerCase())) {
      const queue: QueueData = { name: q, type: 'FIFO', shared: false };
      d.dataModules.queues.push(queue);
    }
  }
}

function ensureModuleData(d: Draft<ArenaModel>, type: ModuleType, config: ModuleConfig) {
  if (type === 'Process') ensureProcessData(d, config as ProcessConfig);
  if (type === 'Seize' || type === 'Release') {
    const c = config as unknown as { name: string; resources: ProcessConfig['resources'] };
    ensureProcessData(d, { ...(config as unknown as ProcessConfig), resources: c.resources, action: type === 'Seize' ? 'Seize Delay' : 'Delay Release' });
  }
}

function ensureEntityType(d: Draft<ArenaModel>, name: string | undefined) {
  const n = name?.trim();
  if (n && !d.dataModules.entities.some(e => e.name.toLowerCase() === n.toLowerCase())) {
    d.dataModules.entities.push({ name: n, picture: 'Person', initialPicture: 'Person' });
  }
}

/** Renaming a data-module row updates the modules and rows that refer to it by name. */
function renameReferences(d: Draft<ArenaModel>, kind: DataKind, oldName: string, newName: string) {
  for (const n of d.nodes) {
    const c = n.config as unknown as Record<string, unknown>;
    if (kind === 'resources' && n.type === 'Process') {
      for (const r of (c.resources as { resourceName: string }[]) ?? []) if (r.resourceName === oldName) r.resourceName = newName;
    }
    if (kind === 'entities') {
      if (n.type === 'Create' && c.entityType === oldName) c.entityType = newName;
      if (n.type === 'Batch' && c.representativeEntityType === oldName) c.representativeEntityType = newName;
    }
    if (kind === 'schedules' && n.type === 'Create') {
      const tba = c.timeBetweenArrivals as { scheduleName?: string } | undefined;
      if (tba?.scheduleName === oldName) tba.scheduleName = newName;
    }
    if (kind === 'variables' && n.type === 'Assign') {
      for (const a of (c.assignments as { variableName?: string }[]) ?? []) if (a.variableName === oldName) a.variableName = newName;
    }
  }
  if (kind === 'schedules') {
    for (const r of d.dataModules.resources) if (r.scheduleName === oldName) r.scheduleName = newName;
  }
  const field = { transporters: 'transporterName', conveyors: 'conveyorName', files: 'fileName' } as Record<string, string>;
  if (field[kind]) {
    for (const n of d.nodes) {
      const c = n.config as unknown as Record<string, unknown>;
      if (c[field[kind]] === oldName) c[field[kind]] = newName;
    }
  }
  if (kind === 'distances') for (const t of d.dataModules.transporters) if (t.distanceSet === oldName) t.distanceSet = newName;
  if (kind === 'segments') for (const c of d.dataModules.conveyors) if (c.segmentSet === oldName) c.segmentSet = newName;
  if (kind === 'failures') {
    for (const r of d.dataModules.resources) for (const f of r.failures ?? []) if (f.failureName === oldName) f.failureName = newName;
    for (const ss of d.dataModules.stateSets) for (const s of ss.states) if (s.autoState === oldName) s.autoState = newName;
  }
  if (kind === 'stateSets') for (const r of d.dataModules.resources) if (r.stateSet === oldName) r.stateSet = newName;
  const setType = { resources: 'Resource', queues: 'Queue', entities: 'Entity' } as Record<string, string>;
  if (setType[kind]) {
    for (const st of d.dataModules.sets) {
      if (st.type === setType[kind]) for (const m of st.members) if (m.name === oldName) m.name = newName;
    }
  }
}

/** The model cannot be changed while a run is being animated (Arena: End the run to edit). */
export function isRunLocked(): boolean {
  const st = useRunStore.getState().status;
  return st === 'animating' || st === 'paused' || st === 'running';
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
    currentSubmodel: null as Level,
  };
}

/** The level if its Submodel still exists, otherwise the Top-Level. */
function validLevel(model: ArenaModel, level: Level): Level {
  return level && model.nodes.some(n => n.id === level && n.type === 'Submodel') ? level : null;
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
    for (const n of clip.nodes) idMap.set(n.id, uuidv4());
    const newNodes: ArenaNode[] = clip.nodes.map(n => {
      const id = idMap.get(n.id)!;
      const name = uniqueCopyName(n.config.name, taken);
      taken.push(name);
      // Modules copied with their Submodel stay in (the copy of) it; the others land on the current level.
      const inCopied = n.submodel !== undefined && idMap.has(n.submodel);
      const { submodel: _old, ...rest } = n;
      void _old;
      const submodel = inCopied ? idMap.get(n.submodel!) : s.currentSubmodel ?? undefined;
      return {
        ...rest,
        id,
        position: inCopied ? n.position : { x: n.position.x + offset, y: n.position.y + offset },
        config: { ...structuredClone(n.config), name } as ModuleConfig,
        ...(submodel ? { submodel } : {}),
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
      for (const n of newNodes) ensureModuleData(d, n.type, n.config);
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
    const ids = withDescendants(s.model, s.selectedNodeIds);   // a Submodel is copied with its contents
    return {
      nodes: structuredClone(s.model.nodes.filter(n => ids.has(n.id))),
      edges: structuredClone(s.model.edges.filter(e => ids.has(e.source) && ids.has(e.target))),
    };
  };

  return {
    ...freshDocumentState(defaultModel(), null),
    clipboard: null,

    commit: (label, recipe) => {
      if (isRunLocked()) return;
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
      if (isRunLocked()) return;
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

    openSubmodel: (id) => set({ currentSubmodel: validLevel(get().model, id), selectedNodeIds: [], selectedEdgeIds: [] }),

    createSubmodel: () => {
      const s = get();
      const members = s.model.nodes.filter(n => s.selectedNodeIds.includes(n.id) && levelOf(n) === s.currentSubmodel);
      if (!members.length) return null;
      const name = nextNumberedName('Submodel', s.model.nodes.map(n => n.config.name));
      const left = Math.min(...members.map(n => n.position.x));
      const right = Math.max(...members.map(n => n.position.x + nodeSize(n).width));
      const top = Math.min(...members.map(n => n.position.y));
      const bottom = Math.max(...members.map(n => n.position.y + nodeSize(n).height));
      const size = nodeSize({ type: 'Submodel', config: { name } });
      const node: ArenaNode = {
        id: uuidv4(), type: 'Submodel', config: { name, description: '' },
        position: { x: Math.round((left + right) / 2 - size.width / 2), y: Math.round((top + bottom) / 2 - size.height / 2) },
        ...(s.currentSubmodel ? { submodel: s.currentSubmodel } : {}),
      };
      const ids = new Set(members.map(n => n.id));
      get().commit(`Create ${name}`, d => {
        d.nodes.push(node as Draft<ArenaNode>);
        for (const n of d.nodes) if (ids.has(n.id)) n.submodel = node.id;
      });
      set({ selectedNodeIds: [node.id], selectedEdgeIds: [] });
      return node.id;
    },

    ungroupSubmodel: (id) => {
      const s = get();
      const sub = s.model.nodes.find(n => n.id === id && n.type === 'Submodel');
      if (!sub) return;
      const children = s.model.nodes.filter(n => n.submodel === id);
      // The contents keep their layout, placed where the Submodel was.
      const dx = children.length ? sub.position.x - Math.min(...children.map(n => n.position.x)) : 0;
      const dy = children.length ? sub.position.y - Math.min(...children.map(n => n.position.y)) : 0;
      const ids = new Set(children.map(n => n.id));
      get().commit(`Ungroup ${sub.config.name}`, d => {
        for (const n of d.nodes) {
          if (!ids.has(n.id)) continue;
          if (sub.submodel) n.submodel = sub.submodel; else delete n.submodel;
          n.position = { x: n.position.x + dx, y: n.position.y + dy };
        }
        d.nodes = d.nodes.filter(n => n.id !== id);
      });
      set({
        currentSubmodel: validLevel(get().model, s.currentSubmodel === id ? sub.submodel ?? null : s.currentSubmodel),
        selectedNodeIds: [...ids], selectedEdgeIds: [],
      });
    },

    addNode: (type, position, connectFrom) => {
      const m = get().model;
      const name = nextNumberedName(type, m.nodes.map(n => n.config.name));
      const level = get().currentSubmodel;
      const node: ArenaNode = { id: uuidv4(), type, position, config: makeDefaultConfig(type, name), ...(level ? { submodel: level } : {}) };
      const from = connectFrom ? m.nodes.find(n => n.id === connectFrom) : undefined;
      const handle = from && type !== 'Create' ? firstFreeExit(m, from) : null;
      get().commit(`Add ${name}`, d => {
        d.nodes.push(node as Draft<ArenaNode>);
        if (from && handle) {
          d.edges.push({ id: uuidv4(), source: from.id, target: node.id, sourceHandle: handle, targetHandle: type === 'Match' ? 'in1' : 'in' });
        }
        ensureModuleData(d, node.type, node.config);
      });
      set({ selectedNodeIds: [node.id], selectedEdgeIds: [] });
      return node;
    },

    updateNodeConfig: (id, config) => {
      const m = get().model;
      const clash = m.nodes.find(n => n.id !== id && n.config.name.trim().toLowerCase() === config.name.trim().toLowerCase());
      if (!config.name.trim()) return 'The module name cannot be empty.';
      if (clash) return `The name "${config.name}" is already used by another module. Module names must be unique.`;
      get().commit(`Edit ${config.name}`, d => {
        const node = d.nodes.find(n => n.id === id);
        if (!node) return;
        node.config = config as Draft<ModuleConfig>;
        // Connections from exit / entry points that no longer exist (e.g. fewer Decide conditions,
        // a smaller Match) are removed.
        const valid = new Set(exitsOf({ type: node.type, config }).map(e => e.id));
        const entries = new Set(entriesOf({ type: node.type, config }).map(e => e.id));
        d.edges = d.edges.filter(e => (e.source !== id || valid.has(e.sourceHandle ?? 'out'))
          && (e.target !== id || node.type !== 'Match' || entries.has(e.targetHandle)));
        ensureModuleData(d, node.type, config);
        if (node.type === 'Create') ensureEntityType(d, (config as CreateConfig).entityType);
        if (node.type === 'Batch') ensureEntityType(d, (config as BatchConfig).representativeEntityType);
      });
      return null;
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
      const problem = connectionProblem(get().model, edge);
      if (problem) return problem;
      get().commit('Connect', d => { d.edges.push({ ...edge, id: uuidv4() }); });
      return null;
    },

    alignSelection: (mode) => {
      const s = get();
      const ids = new Set(s.selectedNodeIds);
      const sel = s.model.nodes.filter(n => ids.has(n.id));
      if (sel.length < 2) return;
      const box = sel.map(n => ({ id: n.id, x: n.position.x, y: n.position.y, ...nodeSize(n) }));
      const pos = new Map<string, { x: number; y: number }>();
      const minX = Math.min(...box.map(b => b.x));
      const maxR = Math.max(...box.map(b => b.x + b.width));
      const minY = Math.min(...box.map(b => b.y));
      const maxB = Math.max(...box.map(b => b.y + b.height));
      const cx = (minX + maxR) / 2;
      const cy = (minY + maxB) / 2;
      for (const b of box) {
        if (mode === 'left') pos.set(b.id, { x: minX, y: b.y });
        if (mode === 'right') pos.set(b.id, { x: maxR - b.width, y: b.y });
        if (mode === 'center') pos.set(b.id, { x: cx - b.width / 2, y: b.y });
        if (mode === 'top') pos.set(b.id, { x: b.x, y: minY });
        if (mode === 'bottom') pos.set(b.id, { x: b.x, y: maxB - b.height });
        if (mode === 'middle') pos.set(b.id, { x: b.x, y: cy - b.height / 2 });
      }
      if (mode === 'distribute-h' || mode === 'distribute-v') {
        const horiz = mode === 'distribute-h';
        const sorted = [...box].sort((a, b) => (horiz ? a.x - b.x : a.y - b.y));
        const total = sorted.reduce((acc, b) => acc + (horiz ? b.width : b.height), 0);
        const span = horiz ? maxR - minX : maxB - minY;
        const gap = (span - total) / (sorted.length - 1);
        let cur = horiz ? minX : minY;
        for (const b of sorted) {
          pos.set(b.id, horiz ? { x: cur, y: b.y } : { x: b.x, y: cur });
          cur += (horiz ? b.width : b.height) + gap;
        }
      }
      const labels: Record<AlignMode, string> = {
        left: 'Align Left', right: 'Align Right', center: 'Align Center', top: 'Align Top', bottom: 'Align Bottom',
        middle: 'Align Middle', 'distribute-h': 'Distribute Horizontally', 'distribute-v': 'Distribute Vertically',
      };
      get().commit(labels[mode], d => {
        for (const n of d.nodes) {
          const p = pos.get(n.id);
          if (p && (p.x !== n.position.x || p.y !== n.position.y)) n.position = { x: Math.round(p.x), y: Math.round(p.y) };
        }
      });
    },

    deleteElements: (nodeIds, edgeIds) => {
      const s = get();
      // Deleting a Submodel deletes its contents.
      const nodeSet = withDescendants(s.model, nodeIds.filter(id => s.model.nodes.some(n => n.id === id)));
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
      const before = get().model.dataModules[kind][index];
      get().commit(`Edit ${row.name}`, d => {
        (d.dataModules[kind] as DataRow[])[index] = row;
        if (before && before.name !== row.name) renameReferences(d, kind, before.name, row.name);
      });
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
      // Everything on the level shown.
      const { model: m, currentSubmodel } = get();
      const ids = new Set(m.nodes.filter(n => levelOf(n) === currentSubmodel).map(n => n.id));
      set({ selectedNodeIds: [...ids], selectedEdgeIds: m.edges.filter(e => ids.has(e.source) && ids.has(e.target)).map(e => e.id) });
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
      get().commit(`Cut ${plural(clip.nodes.length, 'module')}`, d => {
        const ids = new Set(clip.nodes.map(n => n.id));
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
        currentSubmodel: validLevel(entry.model, s.currentSubmodel),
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
        currentSubmodel: validLevel(entry.model, s.currentSubmodel),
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

import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import { v4 as uuidv4 } from 'uuid';
import type {
  ArenaModel, ArenaNode, ArenaEdge, ModuleType, ModuleConfig,
  DataModules, EntityData, ResourceData, QueueData, VariableData,
  ScheduleData, SetData, RunSetup, ModelMetadata
} from '../modules/types';
import {
  defaultModel, defaultCreate, defaultDispose, defaultProcess,
  defaultDecide, defaultBatch, defaultSeparate, defaultAssign, defaultRecord
} from '../modules/defaults';

interface HistoryEntry {
  nodes: ArenaNode[];
  edges: ArenaEdge[];
  dataModules: DataModules;
}

interface ModelState {
  model: ArenaModel;
  isDirty: boolean;
  history: HistoryEntry[];
  historyIndex: number;
  selectedNodeIds: string[];
  selectedEdgeIds: string[];

  // Model mutations
  setNodes: (nodes: ArenaNode[]) => void;
  setEdges: (edges: ArenaEdge[]) => void;
  addNode: (type: ModuleType, position: { x: number; y: number }) => ArenaNode;
  updateNodeConfig: (id: string, config: ModuleConfig) => void;
  updateNodePosition: (id: string, position: { x: number; y: number }) => void;
  deleteNodes: (ids: string[]) => void;
  addEdge: (edge: Omit<ArenaEdge, 'id'>) => void;
  deleteEdges: (ids: string[]) => void;

  // Data modules
  setDataModules: (dm: DataModules) => void;
  addEntity: (entity: EntityData) => void;
  updateEntity: (index: number, entity: EntityData) => void;
  deleteEntity: (index: number) => void;
  addResource: (resource: ResourceData) => void;
  updateResource: (index: number, resource: ResourceData) => void;
  deleteResource: (index: number) => void;
  addQueue: (queue: QueueData) => void;
  updateQueue: (index: number, queue: QueueData) => void;
  deleteQueue: (index: number) => void;
  addVariable: (variable: VariableData) => void;
  updateVariable: (index: number, variable: VariableData) => void;
  deleteVariable: (index: number) => void;
  addSchedule: (schedule: ScheduleData) => void;
  updateSchedule: (index: number, schedule: ScheduleData) => void;
  deleteSchedule: (index: number) => void;
  addSet: (set: SetData) => void;
  updateSet: (index: number, set: SetData) => void;
  deleteSet: (index: number) => void;

  // Run setup and metadata
  updateRunSetup: (runSetup: RunSetup) => void;
  updateMetadata: (metadata: ModelMetadata) => void;

  // Selection
  selectNodes: (ids: string[]) => void;
  selectEdges: (ids: string[]) => void;
  clearSelection: () => void;

  // Undo/Redo
  undo: () => void;
  redo: () => void;
  pushHistory: () => void;

  // Persistence
  loadModel: (model: ArenaModel) => void;
  newModel: () => void;
  markClean: () => void;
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

const MAX_HISTORY = 50;

export const useModelStore = create<ModelState>()(
  immer((set, get) => ({
    model: defaultModel(),
    isDirty: false,
    history: [],
    historyIndex: -1,
    selectedNodeIds: [],
    selectedEdgeIds: [],

    setNodes: (nodes) => set((s) => { s.model.nodes = nodes; s.isDirty = true; }),
    setEdges: (edges) => set((s) => { s.model.edges = edges; s.isDirty = true; }),

    addNode: (type, position) => {
      const existing = get().model.nodes.filter(n => n.type === type);
      const name = `${type} ${existing.length + 1}`;
      const node: ArenaNode = {
        id: uuidv4(),
        type,
        position,
        config: makeDefaultConfig(type, name),
      };
      set((s) => { s.model.nodes.push(node); s.isDirty = true; });
      get().pushHistory();
      return node;
    },

    updateNodeConfig: (id, config) => {
      set((s) => {
        const node = s.model.nodes.find(n => n.id === id);
        if (node) { node.config = config; s.isDirty = true; }
      });
      get().pushHistory();
    },

    updateNodePosition: (id, position) => {
      set((s) => {
        const node = s.model.nodes.find(n => n.id === id);
        if (node) { node.position = position; s.isDirty = true; }
      });
    },

    deleteNodes: (ids) => {
      set((s) => {
        s.model.nodes = s.model.nodes.filter(n => !ids.includes(n.id));
        s.model.edges = s.model.edges.filter(e => !ids.includes(e.source) && !ids.includes(e.target));
        s.isDirty = true;
      });
      get().pushHistory();
    },

    addEdge: (edge) => {
      set((s) => {
        s.model.edges.push({ ...edge, id: uuidv4() });
        s.isDirty = true;
      });
      get().pushHistory();
    },

    deleteEdges: (ids) => {
      set((s) => {
        s.model.edges = s.model.edges.filter(e => !ids.includes(e.id));
        s.isDirty = true;
      });
      get().pushHistory();
    },

    setDataModules: (dm) => set((s) => { s.model.dataModules = dm; s.isDirty = true; }),

    addEntity: (entity) => set((s) => { s.model.dataModules.entities.push(entity); s.isDirty = true; }),
    updateEntity: (i, entity) => set((s) => { s.model.dataModules.entities[i] = entity; s.isDirty = true; }),
    deleteEntity: (i) => set((s) => { s.model.dataModules.entities.splice(i, 1); s.isDirty = true; }),

    addResource: (resource) => set((s) => { s.model.dataModules.resources.push(resource); s.isDirty = true; }),
    updateResource: (i, resource) => set((s) => { s.model.dataModules.resources[i] = resource; s.isDirty = true; }),
    deleteResource: (i) => set((s) => { s.model.dataModules.resources.splice(i, 1); s.isDirty = true; }),

    addQueue: (queue) => set((s) => { s.model.dataModules.queues.push(queue); s.isDirty = true; }),
    updateQueue: (i, queue) => set((s) => { s.model.dataModules.queues[i] = queue; s.isDirty = true; }),
    deleteQueue: (i) => set((s) => { s.model.dataModules.queues.splice(i, 1); s.isDirty = true; }),

    addVariable: (v) => set((s) => { s.model.dataModules.variables.push(v); s.isDirty = true; }),
    updateVariable: (i, v) => set((s) => { s.model.dataModules.variables[i] = v; s.isDirty = true; }),
    deleteVariable: (i) => set((s) => { s.model.dataModules.variables.splice(i, 1); s.isDirty = true; }),

    addSchedule: (sc) => set((s) => { s.model.dataModules.schedules.push(sc); s.isDirty = true; }),
    updateSchedule: (i, sc) => set((s) => { s.model.dataModules.schedules[i] = sc; s.isDirty = true; }),
    deleteSchedule: (i) => set((s) => { s.model.dataModules.schedules.splice(i, 1); s.isDirty = true; }),

    addSet: (st) => set((s) => { s.model.dataModules.sets.push(st); s.isDirty = true; }),
    updateSet: (i, st) => set((s) => { s.model.dataModules.sets[i] = st; s.isDirty = true; }),
    deleteSet: (i) => set((s) => { s.model.dataModules.sets.splice(i, 1); s.isDirty = true; }),

    updateRunSetup: (runSetup) => set((s) => { s.model.runSetup = runSetup; s.isDirty = true; }),
    updateMetadata: (metadata) => set((s) => { s.model.metadata = metadata; s.isDirty = true; }),

    selectNodes: (ids) => set((s) => { s.selectedNodeIds = ids; }),
    selectEdges: (ids) => set((s) => { s.selectedEdgeIds = ids; }),
    clearSelection: () => set((s) => { s.selectedNodeIds = []; s.selectedEdgeIds = []; }),

    pushHistory: () => {
      const { model, history, historyIndex } = get();
      const entry: HistoryEntry = {
        nodes: JSON.parse(JSON.stringify(model.nodes)),
        edges: JSON.parse(JSON.stringify(model.edges)),
        dataModules: JSON.parse(JSON.stringify(model.dataModules)),
      };
      const newHistory = history.slice(0, historyIndex + 1);
      newHistory.push(entry);
      if (newHistory.length > MAX_HISTORY) newHistory.shift();
      set((s) => {
        s.history = newHistory;
        s.historyIndex = newHistory.length - 1;
      });
    },

    undo: () => {
      const { history, historyIndex } = get();
      if (historyIndex <= 0) return;
      const entry = history[historyIndex - 1];
      set((s) => {
        s.model.nodes = entry.nodes;
        s.model.edges = entry.edges;
        s.model.dataModules = entry.dataModules;
        s.historyIndex = historyIndex - 1;
        s.isDirty = true;
      });
    },

    redo: () => {
      const { history, historyIndex } = get();
      if (historyIndex >= history.length - 1) return;
      const entry = history[historyIndex + 1];
      set((s) => {
        s.model.nodes = entry.nodes;
        s.model.edges = entry.edges;
        s.model.dataModules = entry.dataModules;
        s.historyIndex = historyIndex + 1;
        s.isDirty = true;
      });
    },

    loadModel: (model) => set((s) => {
      s.model = model;
      s.isDirty = false;
      s.history = [];
      s.historyIndex = -1;
      s.selectedNodeIds = [];
      s.selectedEdgeIds = [];
    }),

    newModel: () => {
      const m = defaultModel();
      set((s) => {
        s.model = m;
        s.isDirty = false;
        s.history = [];
        s.historyIndex = -1;
        s.selectedNodeIds = [];
        s.selectedEdgeIds = [];
      });
    },

    markClean: () => set((s) => { s.isDirty = false; }),
  }))
);

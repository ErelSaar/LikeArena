import { create } from 'zustand';

export type SpreadsheetTab =
  | 'Entity' | 'Queue' | 'Resource' | 'Variable' | 'Schedule' | 'Set';

export type DialogType =
  | 'Create' | 'Dispose' | 'Process' | 'Decide'
  | 'Batch' | 'Separate' | 'Assign' | 'Record'
  | 'RunSetup' | 'About' | null;

interface UIState {
  projectBarWidth: number;
  spreadsheetHeight: number;
  projectBarVisible: boolean;
  spreadsheetVisible: boolean;
  activeSpreadsheetTab: SpreadsheetTab;
  openDialog: DialogType;
  openDialogNodeId: string | null;
  statusMessage: string;
  showGrid: boolean;
  snapToGrid: boolean;
  gridSize: number;

  setProjectBarWidth: (w: number) => void;
  setSpreadsheetHeight: (h: number) => void;
  setProjectBarVisible: (v: boolean) => void;
  setSpreadsheetVisible: (v: boolean) => void;
  setActiveSpreadsheetTab: (tab: SpreadsheetTab) => void;
  openModuleDialog: (type: DialogType, nodeId?: string) => void;
  closeDialog: () => void;
  setStatusMessage: (msg: string) => void;
  setShowGrid: (v: boolean) => void;
  setSnapToGrid: (v: boolean) => void;
}

export const useUIStore = create<UIState>((set) => ({
  projectBarWidth: 180,
  spreadsheetHeight: 180,
  projectBarVisible: true,
  spreadsheetVisible: true,
  activeSpreadsheetTab: 'Entity',
  openDialog: null,
  openDialogNodeId: null,
  statusMessage: 'Ready',
  showGrid: true,
  snapToGrid: true,
  gridSize: 20,

  setProjectBarWidth: (w) => set({ projectBarWidth: w }),
  setSpreadsheetHeight: (h) => set({ spreadsheetHeight: h }),
  setProjectBarVisible: (v) => set({ projectBarVisible: v }),
  setSpreadsheetVisible: (v) => set({ spreadsheetVisible: v }),
  setActiveSpreadsheetTab: (tab) => set({ activeSpreadsheetTab: tab }),
  openModuleDialog: (type, nodeId) => set({ openDialog: type, openDialogNodeId: nodeId ?? null }),
  closeDialog: () => set({ openDialog: null, openDialogNodeId: null }),
  setStatusMessage: (msg) => set({ statusMessage: msg }),
  setShowGrid: (v) => set({ showGrid: v }),
  setSnapToGrid: (v) => set({ snapToGrid: v }),
}));

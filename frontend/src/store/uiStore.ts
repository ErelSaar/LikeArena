import { create } from 'zustand';

export type SpreadsheetTab =
  | 'Entity' | 'Queue' | 'Resource' | 'Variable' | 'Schedule' | 'Set';

export type DialogType =
  | 'Create' | 'Dispose' | 'Process' | 'Decide'
  | 'Batch' | 'Separate' | 'Assign' | 'Record'
  | 'RunSetup' | 'About' | null;

export interface MessageBoxRequest {
  title: string;
  message: string;
  /** Button labels, first one is the default (Enter); the last one is used for Escape. */
  buttons: string[];
  icon?: 'question' | 'warning' | 'error' | 'info';
  resolve: (button: string) => void;
}

export interface RecentFileEntry {
  name: string;
  openedAt: number;
}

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
  messageBox: MessageBoxRequest | null;
  recentFiles: RecentFileEntry[];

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
  /** Shows a modal message box and resolves with the clicked button label. */
  showMessageBox: (opts: Omit<MessageBoxRequest, 'resolve'>) => Promise<string>;
  closeMessageBox: (button: string) => void;
  setRecentFiles: (files: RecentFileEntry[]) => void;
}

export const useUIStore = create<UIState>((set, get) => ({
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
  messageBox: null,
  recentFiles: [],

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
  showMessageBox: (opts) => new Promise<string>((resolve) => {
    // Only one message box at a time: a pending one is answered with its cancel button.
    const pending = get().messageBox;
    if (pending) pending.resolve(pending.buttons[pending.buttons.length - 1]);
    set({ messageBox: { ...opts, resolve } });
  }),
  closeMessageBox: (button) => {
    const box = get().messageBox;
    set({ messageBox: null });
    box?.resolve(button);
  },
  setRecentFiles: (files) => set({ recentFiles: files }),
}));

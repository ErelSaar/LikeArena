import { create } from 'zustand';

import type { ModuleType } from '../modules/types';

export type DataTab = 'Entity' | 'Queue' | 'Resource' | 'Variable' | 'Schedule' | 'Set'
  | 'Sequence' | 'Transporter' | 'Distance' | 'Conveyor' | 'Segment' | 'File' | 'Failure' | 'StateSet';
export type ModuleTab = ModuleType;
/** Spreadsheet shows a data module, or all flowchart modules of one type (Arena behaviour). */
export type SpreadsheetTab = DataTab | ModuleTab;

export type DialogType = ModuleType | 'RunSetup' | 'About' | 'NamedViews' | 'Find' | 'InputAnalyzer' | 'ProcessAnalyzer' | 'Examples' | null;

/** A connection drawn to or from a Submodel: which module inside it is meant is asked in a dialog. */
export interface SubmodelConnectRequest { source: string; sourceHandle: string; target: string; targetHandle: string }

export interface MessageBoxRequest {
  title: string;
  message: string;
  /** Button labels, first one is the default (Enter); the last one is used for Escape. */
  buttons: string[];
  icon?: 'question' | 'warning' | 'error' | 'info';
  resolve: (button: string) => void;
}

export interface IssueItem {
  message: string;
  moduleId: string | null;
  severity: 'error' | 'warning';
}

export interface IssueList {
  title: string;
  summary: string;
  items: IssueItem[];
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
  /** Arena Object > Auto-Connect: a module added while one is selected is connected to it. */
  autoConnect: boolean;
  /** Errors/Warnings window (Check Model and Run). */
  issues: IssueList | null;
  /** Request to scroll the canvas to a module (Find). */
  focusRequest: { nodeId: string; nonce: number } | null;
  /** Current canvas zoom (1 = 100%). */
  zoom: number;
  /** Open Help topic (F1), shown above any dialog; null = closed. */
  helpTopic: string | null;
  openHelp: (topic: string) => void;
  closeHelp: () => void;
  /** Colours the Draw toolbar gives new shapes and applies to selected ones. */
  drawColors: { line: string; fill: string; text: string };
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
  setAutoConnect: (v: boolean) => void;
  showIssues: (list: IssueList | null) => void;
  focusModule: (nodeId: string) => void;
  submodelConnect: SubmodelConnectRequest | null;
  setSubmodelConnect: (r: SubmodelConnectRequest | null) => void;
  setZoom: (zoom: number) => void;
  setDrawColor: (kind: 'line' | 'fill' | 'text', color: string) => void;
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
  autoConnect: true,
  issues: null,
  focusRequest: null,
  zoom: 1,
  helpTopic: null,
  openHelp: (topic) => set({ helpTopic: topic }),
  closeHelp: () => set({ helpTopic: null }),
  drawColors: { line: '#333333', fill: '#ffffff', text: '#000000' },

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
  setAutoConnect: (v) => set({ autoConnect: v }),
  showIssues: (list) => set({ issues: list }),
  focusModule: (nodeId) => set({ focusRequest: { nodeId, nonce: Date.now() } }),
  submodelConnect: null,
  setSubmodelConnect: (r) => set({ submodelConnect: r }),
  setZoom: (zoom) => set({ zoom }),
  setDrawColor: (kind, color) => set({ drawColors: { ...get().drawColors, [kind]: color } }),
}));

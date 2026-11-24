import { create } from 'zustand';

export type RunStatus = 'idle' | 'running' | 'paused' | 'complete' | 'error';

export interface SimEvent {
  time: number;
  entityId: string;
  action: string;
  moduleId: string;
  data?: Record<string, unknown>;
}

export interface EntityStats {
  name: string;
  numberIn: number;
  numberOut: number;
  avgTimeInSystem: number;
  avgWaitTime: number;
  avgVATime: number;
  avgNVATime: number;
  avgTransferTime: number;
  avgOtherTime: number;
  wip: number;
}

export interface ResourceStats {
  name: string;
  scheduledUtilization: number;
  numberBusy: number;
  numberScheduled: number;
  instantaneousUtil: number;
  avgTimePerUse: number;
  numberSeized: number;
  numberPreempted: number;
}

export interface QueueStats {
  name: string;
  avgNumberWaiting: number;
  avgTimeWaiting: number;
  maxNumberWaiting: number;
  maxTimeWaiting: number;
  numberWaiting: number;
}

export interface ReplicationStats {
  replication: number;
  entities: EntityStats[];
  resources: ResourceStats[];
  queues: QueueStats[];
}

export interface SimResults {
  replications: ReplicationStats[];
  summary: {
    entities: EntityStats[];
    resources: ResourceStats[];
    queues: QueueStats[];
  };
  errors?: string[];
}

interface RunState {
  status: RunStatus;
  currentTime: number;
  events: SimEvent[];
  results: SimResults | null;
  error: string | null;
  animationSpeed: number;
  currentEventIndex: number;

  setStatus: (s: RunStatus) => void;
  setCurrentTime: (t: number) => void;
  setEvents: (events: SimEvent[]) => void;
  setResults: (r: SimResults) => void;
  setError: (e: string | null) => void;
  setAnimationSpeed: (s: number) => void;
  setCurrentEventIndex: (i: number) => void;
  reset: () => void;
}

export const useRunStore = create<RunState>((set) => ({
  status: 'idle',
  currentTime: 0,
  events: [],
  results: null,
  error: null,
  animationSpeed: 1,
  currentEventIndex: 0,

  setStatus: (status) => set({ status }),
  setCurrentTime: (currentTime) => set({ currentTime }),
  setEvents: (events) => set({ events }),
  setResults: (results) => set({ results }),
  setError: (error) => set({ error }),
  setAnimationSpeed: (animationSpeed) => set({ animationSpeed }),
  setCurrentEventIndex: (i) => set({ currentEventIndex: i }),
  reset: () => set({ status: 'idle', currentTime: 0, events: [], results: null, error: null, currentEventIndex: 0 }),
}));

# LikeArena Architecture

## System Overview

```
Browser (React SPA)
  ├── Model Editor (React Flow canvas)
  ├── Spreadsheet View (TanStack Table)
  ├── Module Dialogs (React forms)
  ├── Run Controls (toolbar)
  ├── Reports View (HTML tables + charts)
  └── State Management (Zustand)
        ↕ HTTP/WebSocket
Backend (FastAPI)
  ├── /api/simulate  → SimPy engine
  ├── /api/validate  → model validator
  ├── /api/report    → statistics formatter
  └── SimPy + NumPy + SciPy
```

## Frontend Layers

### 1. Model Editor (`frontend/src/editor/`)
- Canvas: React Flow nodes + edges
- Node types: one per Arena module (Create, Process, Decide, etc.)
- Edge types: connector with arrow
- Node components render Arena-faithful shapes via SVG

### 2. Application State (`frontend/src/store/`)
- `modelStore.ts`: nodes, edges, module configs, data modules
- `runStore.ts`: simulation state, results, animation events
- `uiStore.ts`: panel sizes, selected modules, dialog visibility

### 3. Module System (`frontend/src/modules/`)
- `types.ts`: TypeScript interfaces for all module configs
- `schema.ts`: Zod validation schemas per module type
- `defaults.ts`: default config values per module type
- One file per module for dialog component

### 4. Simulation Interface (`frontend/src/simulation/`)
- `api.ts`: HTTP client for backend simulation endpoints
- `runner.ts`: manages run state, polling, animation
- `animator.ts`: replays event log for canvas animation
- `distributions.ts`: client-side expression parser/previewer

### 5. Reports (`frontend/src/reports/`)
- `ReportView.tsx`: tabular Arena-style report layout
- `charts.tsx`: utilization charts, histograms
- `export.ts`: CSV export

## Backend Layers

### 1. API (`backend/app/api/`)
- `routes/simulate.py`: POST /api/simulate → run model
- `routes/validate.py`: POST /api/validate → check model
- `routes/report.py`: GET /api/report/{run_id} → fetch results

### 2. Simulation Engine (`backend/app/engine/`)
- `engine.py`: SimPy-based discrete-event engine
- `modules/`: one file per Arena module with SimPy implementation
- `distributions.py`: distribution sampler (EXPO, NORM, TRIA, etc.)
- `expression.py`: expression parser for Arena attribute/variable expressions
- `statistics.py`: time-weighted and observation-based stats collector
- `replication.py`: multi-replication runner with CI calculations

### 3. Model Schema (`backend/app/schema/`)
- `model.py`: Pydantic model schema (matches frontend JSON format)
- `validator.py`: semantic validation (resource references, cycle checks, etc.)

## Model JSON Format

```json
{
  "version": "1.0",
  "metadata": {
    "title": "My Model",
    "analyst": "",
    "description": ""
  },
  "runSetup": {
    "replications": 1,
    "replicationLength": 480,
    "timeUnit": "Minutes",
    "warmupPeriod": 0,
    "hoursPerDay": 8
  },
  "nodes": [
    {
      "id": "create-1",
      "type": "Create",
      "position": { "x": 100, "y": 200 },
      "config": {
        "name": "Arrive",
        "entityType": "Entity 1",
        "timeBetweenArrivals": { "type": "Random", "distribution": "EXPO", "mean": 10 },
        "entitiesPerArrival": 1,
        "maxArrivals": -1,
        "firstCreation": 0
      }
    }
  ],
  "edges": [
    { "id": "e1", "source": "create-1", "target": "process-1", "sourceHandle": "out", "targetHandle": "in" }
  ],
  "dataModules": {
    "entities": [{ "name": "Entity 1", "picture": "Person", "initialPicture": "Person" }],
    "resources": [{ "name": "Worker", "type": "Fixed", "capacity": 1, "costPerBusy": 0, "costPerHour": 0 }],
    "queues": [{ "name": "Process 1.Queue", "type": "FIFO", "shared": false }],
    "variables": [],
    "schedules": [],
    "sets": []
  }
}
```

## Communication Protocol

### Simulate
POST /api/simulate
Request: { model: ModelJSON, seed: number }
Response: { runId: string, status: "running" | "complete" | "error", events: EventLog[], results: SimResults }

### EventLog Entry
{ time: number, entityId: string, action: "arrive"|"seize"|"release"|"delay_start"|"delay_end"|"depart", moduleId: string, data: any }

### SimResults
{ entities: EntityStats, resources: ResourceStats[], queues: QueueStats[], userDefined: UserStats[], replications: ReplicationStats[] }

## Panel Layout

```
┌─────────────────────────────────────────────────────────┐
│  Menu Bar                                                │
│  Toolbar (Standard | Draw | Run)                        │
├──────────┬──────────────────────────────────────────────┤
│ Project  │  Flowchart View (React Flow canvas)          │
│ Bar      │                                              │
│ (Basic   │                                              │
│ Process) │                                              │
│          ├──────────────────────────────────────────────┤
│ (Basic   │  Spreadsheet View (TanStack Table)           │
│ Process  │  [Entity][Queue][Resource][Variable]...      │
│ Data)    │                                              │
│          │                                              │
│ (Adv.    │                                              │
│ Process) │                                              │
└──────────┴──────────────────────────────────────────────┘
│  Status Bar                                             │
└─────────────────────────────────────────────────────────┘
```

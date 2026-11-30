# LikeArena Implementation Plan

## Phase 1 — Research and Architecture (complete)
- [x] Arena interface analysis → docs/ARENA_REFERENCE.md
- [x] Architecture design → docs/ARCHITECTURE.md
- [x] Feature matrix → docs/FEATURE_MATRIX.md
- [x] Task tracking → TASKS.md
- [x] Engineering rules → CLAUDE.md

## Phase 2 — Familiar Desktop Interface
1. Scaffold frontend with Vite + React + TypeScript
2. Install React Flow, Tailwind CSS, Zustand, TanStack Table
3. Build application shell: menu bar, toolbars, status bar
4. Build Project Bar with module palette
5. Build Flowchart View (React Flow canvas)
6. Implement Arena-faithful module shapes (SVG custom nodes)
7. Implement drag-from-palette → drop onto canvas
8. Implement directional connectors
9. Build Spreadsheet View (TanStack Table)
10. Build module configuration dialogs (all 8 Basic Process)
11. Implement Undo/Redo (Zustand history)
12. Implement Save/Load (JSON file)
13. Implement grid + snap
14. Implement zoom + pan
15. Implement selection, multi-select, copy/paste, delete

## Phase 3 — Core Simulation Engine
1. Scaffold backend with FastAPI
2. Install SimPy, NumPy, SciPy, Pydantic
3. Define Pydantic model schema
4. Implement semantic model validator
5. Implement distribution sampler
6. Implement expression parser
7. Implement core SimPy engine (entity lifecycle, resource, queue)
8. Implement multi-replication runner
9. Implement statistics collector (time-weighted + observation)
10. Implement CI calculations (half-width)
11. Add /api/simulate, /api/validate endpoints
12. Write unit tests for engine components

## Phase 4 — Basic Process Modules (engine + UI integration)
For each module: Create, Dispose, Process, Decide, Batch, Separate, Assign, Record
- Engine logic in SimPy
- Configuration dialog
- Spreadsheet row
- Unit tests
- Integration test

## Phase 5 — Reporting and Animation
1. Implement Run Setup dialog
2. Connect frontend Run toolbar to backend
3. Implement event log streaming/polling
4. Implement canvas entity animation
5. Implement report view (tabular)
6. Implement CSV export
7. Add replication summary with half-width CI

## Phase 6 — Advanced Modules
Implement in documented Arena order: Seize, Delay, Release, Hold, Signal,
Match, Pickup, Dropoff, Search, Remove, Store, Unstore, Enter, Leave,
Station, Route, then material-handling modules.

## Phase 7 — Analysis Tools
Input Analyzer, Output Analyzer, experiment comparison.

## Phase 8 — Verification
- Validation against M/M/1 and M/M/c analytical results
- End-to-end Playwright tests
- Visual fidelity review

## Phase 9 — Deployment
- Vercel Services config for the whole repo (vercel.json): frontend (Vite) + backend (FastAPI)
- Environment variable documentation

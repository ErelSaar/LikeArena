# LikeArena — Task Tracking

## CURRENT CHECKPOINT
Upgrade plan in docs/UPGRADE_SPEC.md (approved 2026-11-30). Phase A (reliable editing + files) is COMPLETE.
NEXT: Phase B or C per the spec (user to confirm order; recommended C — safe expression parser / engine
fidelity, it also closes the eval() security hole in the backend).

Both servers running:
- Frontend: http://localhost:5173
- Backend: http://localhost:8000

## Completed
- [x] Phase 1: docs/ARENA_REFERENCE.md, docs/ARCHITECTURE.md, docs/FEATURE_MATRIX.md, docs/IMPLEMENTATION_PLAN.md, docs/TEST_STRATEGY.md, CLAUDE.md, TASKS.md, .gitignore
- [x] Phase 2: Full Arena-style UI — menu bar, toolbars, Project Bar, Flowchart View, Spreadsheet View, all 8 module dialogs, Run Setup dialog, resizable panels, undo/redo, save/load JSON
- [x] Phase 3: SimPy engine — all 8 Basic Process modules, 9 distributions, statistics, multi-replication, 20/20 tests pass including M/M/1 validation

## Upgrade Phase A — Editing & files (COMPLETE)
- [x] History rewrite: one undo step per action, baseline, labels, drag = 1 step, spreadsheet/run-setup undoable
- [x] Selection fixed (controlled), Delete + Backspace, connection select/delete, rubber-band select, right-click menu
- [x] Cut/Copy/Paste/Duplicate with unique names; unique module names on add
- [x] Spreadsheet: generic sheet, commit on blur, validation, row delete with reference warning, Schedule/Set editing
- [x] Save/Save As/Open (File System Access API + download fallback), zod validation + format migration
- [x] Save-changes prompt, beforeunload, IndexedDB autosave + recovery, Recent Files
- [x] Tests: 38 Vitest unit (frontend/src/**/*.test.ts), 17 Playwright e2e (frontend/e2e)

## Upgrade Phases B–D — see docs/UPGRADE_SPEC.md §6

## In Progress — Phase 4/5
- [ ] Entity animation on canvas during simulation playback
- [ ] Live resource/queue status indicators on nodes during run
- [ ] Simulation clock display updating in real time
- [ ] Results report view improvements (confidence intervals, tabular)
- [ ] Record module: spreadsheet rows for counters/tallies

## Phase 6 Queue (Advanced Modules)
- [ ] Seize module (engine + UI)
- [ ] Delay module (engine + UI)
- [ ] Release module (engine + UI)
- [ ] Hold module (engine + UI)
- [ ] Signal module (engine + UI)
- [ ] Match, Pickup, Dropoff, Search, Remove, Store, Unstore
- [ ] Advanced Transfer: Enter, Leave, Station, Route
- [ ] Transporters and Conveyors

## Phase 7-9 Queue
- [ ] Input/Output Analyzer
- [x] Vercel deployment config (vercel.json, Vercel Services: frontend + backend, whole repo)
- [ ] Playwright end-to-end tests
- [ ] Visual fidelity checklist review

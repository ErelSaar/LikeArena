# LikeArena Feature Matrix

Legend: [ ] Not started | [~] In progress | [x] Complete | [!] Known deviation

## Phase 2: Application Shell

| Feature | UI | Engine | Tests | Status | Notes |
|---|---|---|---|---|---|
| Menu bar (File/Edit/View/Tools/Arrange/Object/Run/Help) | [x] | - | [x] | [x] | Window menu removed (single view) |
| Standard toolbar | [ ] | - | [ ] | [ ] | |
| Run toolbar | [ ] | - | [ ] | [ ] | |
| Project Bar (collapsible left panel) | [ ] | - | [ ] | [ ] | |
| Flowchart View (React Flow canvas) | [ ] | - | [ ] | [ ] | |
| Spreadsheet View (data + module spreadsheets) | [x] | - | [x] | [x] | Phase B |
| Resizable split panels | [ ] | - | [ ] | [ ] | |
| Status bar | [ ] | - | [ ] | [ ] | |
| Grid and snap | [ ] | - | [ ] | [ ] | |
| Zoom and pan | [ ] | - | [ ] | [ ] | |
| Undo/Redo (one step per action, labels, drag/spreadsheet/run setup) | [x] | - | [x] | [x] | Phase A |
| Save / Save As / Open (same file on disk, validation, migration) | [x] | - | [x] | [x] | Phase A; Safari/Firefox fall back to download [!] |
| Unsaved-changes prompt, beforeunload, autosave + recovery, recent files | [x] | - | [x] | [x] | Phase A |
| Selection, Delete/Backspace, connection delete, right-click menu | [x] | - | [x] | [x] | Phase A |
| Cut / Copy / Paste / Duplicate with unique names | [x] | - | [x] | [x] | Phase A |
| .gitignore and project scaffolding | [x] | - | - | [x] | |

## Phase 3: Core Simulation Engine

| Feature | UI | Engine | Tests | Status | Notes |
|---|---|---|---|---|---|
| SimPy event loop integration | - | [x] | [x] | [x] | Phase C |
| Entity lifecycle (create/move/dispose) | - | [x] | [x] | [x] | |
| Simulation clock | - | [x] | [x] | [x] | |
| Resource management (quantity, priority, fixed/infinite/schedule) | - | [x] | [x] | [x] | Phase C |
| Queue management (FIFO/LIFO/Lowest/Highest attribute) | - | [x] | [x] | [x] | Cyclical = FIFO [!] |
| Distribution sampler (EXPO/NORM/TRIA/UNIF/WEIB/ERLA/LOGN/BETA/GAMM/POIS/DISC/CONT) | - | [x] | [x] | [x] | |
| Expression parser (safe, Arena syntax, NQ/NR/MR/NC/TNOW) | - | [x] | [x] | [x] | Phase C, replaces eval |
| Multi-replication runner (independent seeded streams) | - | [x] | [x] | [x] | |
| Warm-up period handling (statistics cleared) | - | [x] | [x] | [x] | |
| Deterministic seeding (Run Setup seed) | [x] | [x] | [x] | [x] | |
| Time-unit conversion (base units, hours per day) | [x] | [x] | [x] | [x] | |
| Entity pictures (library of 20) + Assign Picture in the animation | [x] | [x] | [x] | [x] | 2026-12-02 |
| Expression Builder + expressions checked while typing | [x] | [x] | [x] | [x] | 2026-12-02 |
| Category by Replication report + CSV of every replication | [x] | - | [x] | [x] | 2026-12-02 |
| Help (F1, module topics) + booklet example models (File > Examples) | [x] | [x] | [x] | [x] | 2026-12-02 |
| Step: one entity move, highlighted module / entity, status text | [x] | - | [x] | [x] | 2026-12-02 |
| Long runs animated to the end (event log in pages, POST /api/events) | [x] | [x] | [x] | [x] | 2026-12-02 |
| Movement paths (Segment / Distance lines), conveyor travel along segments, transporter vehicles | [x] | [x] | [x] | [x] | 2026-12-02 |
| Resource StateSets, Seize Resource State, Frequencies report (percent / occurrences / average time) | [x] | [x] | [x] | [x] | 2026-12-02 |
| Submodels (create / open / close / ungroup, Navigate panel, To / From markers, animation per level) | [x] | - | [x] | [x] | 2026-12-02 |
| Costing (entity holding, resource busy/idle/per use, VA/NVA/Wait/Transfer/Other cost) | [x] | [x] | [x] | [x] | 2026-12-02 |

## Phase 4: Basic Process Modules

### Flowchart Modules

| Module | Shape | Dialog | Spreadsheet | Engine | Tests | Status |
|---|---|---|---|---|---|---|
| Create | [x] | [x] | [x] | [x] | [x] | [x] |
| Dispose | [x] | [x] | [x] | [x] | [x] | [x] |
| Process | [x] | [x] | [x] | [x] | [x] | [x] |
| Decide | [x] | [x] | [x] | [x] | [x] | [x] |
| Batch | [x] | [x] | [x] | [x] | [x] | [x] |
| Separate | [x] | [x] | [x] | [x] | [x] | [x] |
| Assign | [x] | [x] | [x] | [x] | [x] | [x] |
| Record | [x] | [x] | [x] | [x] | [x] | [x] |

### Data Modules

| Module | Spreadsheet | Engine | Tests | Status |
|---|---|---|---|---|
| Entity | [ ] | [ ] | [ ] | [ ] |
| Queue | [ ] | [ ] | [ ] | [ ] |
| Resource | [ ] | [ ] | [ ] | [ ] |
| Variable | [ ] | [ ] | [ ] | [ ] |
| Schedule | [ ] | [ ] | [ ] | [ ] |
| Set | [ ] | [ ] | [ ] | [ ] |

## Phase 5: Reporting and Animation

| Feature | UI | Engine | Tests | Status |
|---|---|---|---|---|
| Run controls (Go/Step/Fast-Forward/Pause/End) | [x] | [x] | [x] | [x] |
| Entity animation on canvas (queues, service, travel) | [x] | [x] | [x] | [x] |
| Live resource status (idle/busy/failed/inactive) | [x] | [x] | [x] | [x] |
| Queue length animation | [x] | [x] | [x] | [x] |
| Sim time display + animation speed | [x] | [x] | [x] | [x] |
| Entity statistics report | [x] | [x] | [x] | [x] |
| Resource utilization report | [x] | [x] | [x] | [x] |
| Queue statistics report | [x] | [x] | [x] | [x] |
| User-defined statistics report (tallies, counters, variables, histograms) | [x] | [x] | [x] | [x] |
| Replication summary with CI (Category Overview) | [x] | [x] | [x] | [x] |
| CSV export + print | [x] | - | [x] | [x] |
| Run Setup dialog (base units, seed, infinite length) | [x] | [x] | [x] | [x] |

## Phase 6: Advanced Process Modules

| Module | Shape | Dialog | Engine | Tests | Status |
|---|---|---|---|---|---|
| Seize | [ ] | [ ] | [ ] | [ ] | [ ] |
| Delay | [ ] | [ ] | [ ] | [ ] | [ ] |
| Release | [ ] | [ ] | [ ] | [ ] | [ ] |
| Hold | [ ] | [ ] | [ ] | [ ] | [ ] |
| Signal | [ ] | [ ] | [ ] | [ ] | [ ] |
| Match | [ ] | [ ] | [ ] | [ ] | [ ] |
| Pickup | [ ] | [ ] | [ ] | [ ] | [ ] |
| Dropoff | [ ] | [ ] | [ ] | [ ] | [ ] |
| Search | [ ] | [ ] | [ ] | [ ] | [ ] |
| Remove | [ ] | [ ] | [ ] | [ ] | [ ] |
| Store | [ ] | [ ] | [ ] | [ ] | [ ] |
| Unstore | [ ] | [ ] | [ ] | [ ] | [ ] |

## Phase 6: Advanced Transfer Modules

| Module | Shape | Dialog | Engine | Tests | Status |
|---|---|---|---|---|---|
| Enter | [ ] | [ ] | [ ] | [ ] | [ ] |
| Leave | [ ] | [ ] | [ ] | [ ] | [ ] |
| Station | [ ] | [ ] | [ ] | [ ] | [ ] |
| Route | [ ] | [ ] | [ ] | [ ] | [ ] |
| Transporter | [ ] | [ ] | [ ] | [ ] | [ ] |
| Conveyor | [ ] | [ ] | [ ] | [ ] | [ ] |

## Phase 7: Analysis Tools

| Feature | Status |
|---|---|
| Input Analyzer (distribution fitting) | [x] Tools > Input Analyzer, /api/fit |
| Output Analyzer (output statistics) | [ ] |
| Experiment comparison (Process Analyzer: scenarios, CIs, paired-t, best) | [x] Tools > Process Analyzer |

## Validation Test Models

| Model | Expected Result | Status |
|---|---|---|
| M/M/1 queue (λ=0.1, μ=0.11, 1 server) | Rho≈0.909, Lq≈9.09, Wq≈90.9 min | [ ] |
| M/M/c queue (λ=0.5, μ=0.4, 2 servers) | Rho≈0.625, computed Lq | [ ] |
| Probability routing (50/50) | ~50% entities each path | [ ] |
| Batch/Separate round-trip | Batch size preserved | [ ] |

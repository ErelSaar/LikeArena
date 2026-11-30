# LikeArena Feature Matrix

Legend: [ ] Not started | [~] In progress | [x] Complete | [!] Known deviation

## Phase 2: Application Shell

| Feature | UI | Engine | Tests | Status | Notes |
|---|---|---|---|---|---|
| Menu bar (File/Edit/View/Tools/Arrange/Object/Run/Window/Help) | [ ] | - | [ ] | [ ] | |
| Standard toolbar | [ ] | - | [ ] | [ ] | |
| Run toolbar | [ ] | - | [ ] | [ ] | |
| Project Bar (collapsible left panel) | [ ] | - | [ ] | [ ] | |
| Flowchart View (React Flow canvas) | [ ] | - | [ ] | [ ] | |
| Spreadsheet View (TanStack Table) | [ ] | - | [ ] | [ ] | |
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
| SimPy event loop integration | - | [ ] | [ ] | [ ] | |
| Entity lifecycle (create/move/dispose) | - | [ ] | [ ] | [ ] | |
| Simulation clock | - | [ ] | [ ] | [ ] | |
| Resource management | - | [ ] | [ ] | [ ] | |
| Queue management (FIFO/LIFO/Priority) | - | [ ] | [ ] | [ ] | |
| Distribution sampler (EXPO/NORM/TRIA/UNIF/WEIB/ERLA/LOGN/BETA/GAMM) | - | [ ] | [ ] | [ ] | |
| Expression parser (attributes/variables/arithmetic) | - | [ ] | [ ] | [ ] | |
| Multi-replication runner | - | [ ] | [ ] | [ ] | |
| Warm-up period handling | - | [ ] | [ ] | [ ] | |
| Deterministic seeding | - | [ ] | [ ] | [ ] | |
| Time-unit conversion | - | [ ] | [ ] | [ ] | |

## Phase 4: Basic Process Modules

### Flowchart Modules

| Module | Shape | Dialog | Spreadsheet | Engine | Tests | Status |
|---|---|---|---|---|---|---|
| Create | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] |
| Dispose | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] |
| Process | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] |
| Decide | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] |
| Batch | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] |
| Separate | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] |
| Assign | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] |
| Record | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] |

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
| Run controls (Run/Pause/Stop/Reset/Step) | [ ] | [ ] | [ ] | [ ] |
| Entity animation on canvas | [ ] | [ ] | [ ] | [ ] |
| Live resource status | [ ] | [ ] | [ ] | [ ] |
| Queue length animation | [ ] | [ ] | [ ] | [ ] |
| Sim time display | [ ] | [ ] | [ ] | [ ] |
| Entity statistics report | [ ] | [ ] | [ ] | [ ] |
| Resource utilization report | [ ] | [ ] | [ ] | [ ] |
| Queue statistics report | [ ] | [ ] | [ ] | [ ] |
| User-defined statistics report | [ ] | [ ] | [ ] | [ ] |
| Replication summary with CI | [ ] | [ ] | [ ] | [ ] |
| CSV export | [ ] | [ ] | [ ] | [ ] |
| Run Setup dialog | [ ] | [ ] | [ ] | [ ] |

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
| Input Analyzer (distribution fitting) | [ ] |
| Output Analyzer (output statistics) | [ ] |
| Experiment comparison | [ ] |

## Validation Test Models

| Model | Expected Result | Status |
|---|---|---|
| M/M/1 queue (λ=0.1, μ=0.11, 1 server) | Rho≈0.909, Lq≈9.09, Wq≈90.9 min | [ ] |
| M/M/c queue (λ=0.5, μ=0.4, 2 servers) | Rho≈0.625, computed Lq | [ ] |
| Probability routing (50/50) | ~50% entities each path | [ ] |
| Batch/Separate round-trip | Batch size preserved | [ ] |

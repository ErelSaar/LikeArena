# LikeArena — Task Tracking

## CURRENT CHECKPOINT
Upgrade plan in docs/UPGRADE_SPEC.md: ALL phases (A-G) COMPLETE (2026-12-02).
Course booklet coverage: docs/BOOKLET_COVERAGE.md — every exercise supported, incl. animation.
Arena comparison: docs/ARENA_COMPARISON.md. ALL items 1-12 DONE (2026-12-02).
NEXT: the browser-only upgrades listed in docs/ARENA_COMPARISON.md (share links, results on the canvas, live
Check Model, run comparison), when the user chooses.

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

## Upgrade Phase C — Engine (COMPLETE)
- [x] Safe Arena expression parser (no eval) + tests incl. injection attempts
- [x] Engine rewrite: quantity, priority, all-or-nothing seize, held resources across modules, queue ranking,
      infinite/schedule capacity, arrival schedules, event-driven Batch, Separate, Assign (arrays, entity type),
      Record (count/tally/time between/interval/entity stats), Dispose flag, terminating condition, warm-up clear
- [x] Check Model (compile_model) with module ids; /api/simulate 422 errors; 45 s / 20M-event limits
- [x] Category Overview report (avg, half width, min/max), KPIs, variables stats, histograms, CSV, print
- [x] Run Setup: base time units, seed, infinite length; Create/Assign/Record dialog fixes
- [x] Tests: 130 pytest (M/M/1, M/M/c Erlang C, Little), 39 Vitest, 21 Playwright

## Upgrade Phase B — Editor (COMPLETE)
- [x] Exit points per module (frontend/src/modules/exits.ts = backend required_exits); N-Way Decide exits cond0.. + else
- [x] Connection rules (one per exit, no entry into Create, no self), removed exits drop their connections
- [x] Auto-create Resource / Process queue / entity types; rename propagation; unique module names in dialogs
- [x] Check Model (F4) + run errors in an Errors/Warnings window with Find
- [x] Module spreadsheets (all 8 types, distribution cells as Arena expressions), Auto-Connect, Arrange align/distribute
- [x] Dialog inputs keep typed text (decimals), Process resources accept new names; decorative UI removed
- [x] Tests: 49 Vitest, 30 Playwright

## Upgrade Phase F — Advanced Transfer + ReadWrite (COMPLETE)
- [x] Engine: Station, Route, Sequence (step assignments), Entity.Station/Sequence/Jobstep, station names as numbers
- [x] Transporter + Distance, Request (5 selection rules, priority), Transport, Free
- [x] Conveyor + Segment (line / loop, accumulating / non-accumulating), Access, Convey, Exit, Start, Stop
- [x] File + ReadWrite (read from uploaded CSV; EOF Dispose/Rewind/Error/Ignore)
- [x] Check Model for all of the above; report sections Transporter / Conveyor
- [x] Frontend: schema-driven dialogs + module spreadsheets, palette sections, data spreadsheets, file upload
- [x] Tests: 144 pytest (incl. hand-computed conveyor timings), 52 Vitest, 32 Playwright

## Upgrade Phase E — Advanced Process (COMPLETE)
- [x] Hold (Wait for Signal / Scan for Condition) + Signal
- [x] Seize, Delay, Release modules; Match (2-5 entries, Any / Based on Attribute)
- [x] Failure data module (Time / Count; rules Ignore / Wait) attached to resources; Fraction Failed statistic
- [x] Frontend: schemas, multi-entry Match node, Failure spreadsheet, resource failures column
- [x] Tests: 154 pytest (hand-computed), 56 Vitest, 35 Playwright

## Upgrade Phase G — Arena toolbars (COMPLETE)
- [x] Standard toolbar: New/Open/Save/Print, Cut/Copy/Paste/Delete, Undo/Redo, Zoom In/Out/Fit/%, Grid/Snap, Find, Check Model
- [x] Arrange toolbar: align, distribute, Bring to Front / Send to Back
- [x] Animate toolbar: Clock, Date, Variable, Level, Plot, Histogram, Queue, Resource (server records watched expressions)
- [x] Draw toolbar: Line, Box, Ellipse, Text, line/fill/text colours, resize
- [x] Tests: 158 pytest, 70 Vitest, 43 Playwright

## Arena comparison items 1-2 (COMPLETE)
- [x] Costing: entity Holding Cost / Hour, resource Busy / Idle / Per Use; entity, resource and system cost statistics
- [x] Input Analyzer: /api/fit (10 distributions, square error, chi-square, K-S, empirical) + Tools > Input Analyzer
- [x] Tests: 173 pytest, 73 Vitest, 45 Playwright (incl. inputAnalyzer.spec.ts)

## Arena comparison item 3 — Process Analyzer (COMPLETE)
- [x] Scenarios (controls: resource capacity, variable initial value, replications; program = this model or attached model)
- [x] /api/simulate logEvents=false for scenario runs; sequential runs with Stop; stale results detection
- [x] Responses from report statistics, average ± half width, best / not-different marking, paired-t / Welch comparison, CI chart
- [x] Scenarios saved in the model file; tests: 174 pytest, 84 Vitest, 48 Playwright

## Arena comparison items 4 + 6 — long-run animation and movement paths (COMPLETE)
- [x] Engine: animation events numbered; Replication(log_skip, stop_when_log_full); one cap for all events (watch too)
- [x] POST /api/events {model, seed?, start} -> {events, next}: re-runs replication 1 with the same stream
- [x] Playback.append / more / waitingForEvents; shown events dropped; controller prefetches 8,000 events ahead
- [x] Engine logs frm on route / transport / convey (+ conveyor) and 'vehicle' events (park, empty, loaded moves)
- [x] AnimationLayer: Segment (thick) and Distance (dashed) lines, conveyed entities follow segments, Truck units
- [x] Tests: 194 pytest, 111 Vitest, 57 Playwright

## Arena comparison item 10 — resource StateSets (COMPLETE)
- [x] StateSet data module (states linked to Idle / Busy / Failed / Inactive, a Failure, or none = set by Seize)
- [x] Resource StateSet Name, Seize Resource State; Check Model checks sets, links and Seize states
- [x] Engine: named state per resource, percent / occurrences / average time after warm-up -> 'frequencies'
- [x] Report section Frequencies — Resource States; animation shows the named state
- [x] Tests: 199 pytest (test_states.py), Vitest stateSets / playback / reportData, Playwright StateSet sheet + report

## Arena comparison item 12 — Submodels (COMPLETE)
- [x] node.submodel = id of its Submodel node; frontend/src/modules/submodels.ts (levelView, shownAt, ...)
- [x] Canvas shows one level: connections to the Submodel's shape, To / From markers (double-click = go there)
- [x] Create from Selection / Open / Close / Ungroup (Object menu, right-click), path above the flowchart,
      Navigate panel, Connect through a Submodel dialog; delete / copy / paste take the contents along
- [x] Animation per level, Named Views keep their level, Help topic; backend ignores Submodel nodes
- [x] Tests: 199 pytest, 121 Vitest, 61 Playwright (submodels.spec.ts)

## Arena comparison item 11 — help and booklet examples (COMPLETE)
- [x] 6 examples in frontend/public/examples (index: frontend/src/help/examples.json) with the booklet's data:
      Bank 1, Falafel 3, Cafeteria 1, Mumbai 1, Inventory 1, Machane Yehuda. Factory left out (routing table is an image).
- [x] File / Help > Examples opens one as a new unsaved model; backend/tests/test_examples.py runs each one
- [x] Help window: topic per module + Getting Started, Expressions, Running; F1 (dialog / selection), Help buttons
- [x] Tests: 190 pytest, 104 Vitest, 55 Playwright

## Arena comparison items 7 + 9 — expressions and per-replication report (COMPLETE)
- [x] POST /api/expression: compiles expressions with Check Model's parser and names; returns the model names
- [x] ExpressionInput: checked while typing (dialog draft included), right-click / "…" opens the Expression Builder
- [x] Used in Create, Decide, Batch, Assign, Record, Run Setup, distributions (Expression) and schema dialogs
- [x] Report: Category by Replication view per replication; CSV of every replication
- [x] Tests: 177 pytest, 95 Vitest, 52 Playwright

## Arena comparison items 5 + 8 — pictures and Step (COMPLETE)
- [x] Picture library (20, frontend/src/animation/pictures.tsx = backend PICTURES); Initial Picture set at Create
- [x] Engine sends the picture with an entity's first event and on change (Assign Picture); playback follows it
- [x] Step = one entity move; modules and entity highlighted while paused; status bar text
- [x] Tests: 175 pytest, 88 Vitest, 49 Playwright

## Upgrade Phase D — Run controls & animation (COMPLETE)
- [x] Events carry entity type, seized/released resources, capacity changes, failures/repairs
- [x] Playback engine (frontend/src/animation/playback.ts): state = f(events <= t), frame-rate independent
- [x] Go / Step (F10) / Fast-Forward / Pause (Esc) / End, speed slider, sim clock, run-complete prompt
- [x] Animation layer: queues, entities in service, travel between stations, counters, resource states
- [x] Model read-only during a run; Named Views with hot keys
- [x] Tests: 156 pytest, 62 Vitest, 39 Playwright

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

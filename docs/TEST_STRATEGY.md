# LikeArena Test Strategy

## Frontend (Vitest + React Testing Library + Playwright)

### Unit Tests
- Module dialog renders correct fields per module type
- Zustand store state transitions (add node, delete node, undo, redo)
- Expression parser (client-side preview)
- Distribution parameter validation

### Integration Tests
- Drag module from palette → appears on canvas
- Double-click → dialog opens with correct defaults
- Edit dialog → spreadsheet row updates
- Edit spreadsheet cell → canvas node label updates
- Connect two modules → edge created

### E2E (Playwright)
- Build a simple Create→Process→Dispose model
- Run simulation → results appear
- Save model → reload → model intact
- Screenshots compared against Arena reference checklist

## Backend (Pytest)

### Unit Tests
- Distribution sampler: each distribution, edge cases, negative-value handling
- Expression parser: arithmetic, attribute access, variable reference
- Statistics collector: time-weighted mean, observation mean, CI calculation
- Each engine module: correct SimPy behavior, edge cases

### Integration Tests
- Full model execution: single-server queue, results within tolerance of M/M/1
- Multi-replication: results vary per seed, CI covers true mean
- Warm-up period: statistics reset correctly at warm-up end
- Resource failure: entities queue during failure, resume correctly

### Validation Tests
- M/M/1: λ=0.1 entities/min, μ=0.11 entities/min, 1 server
  - Expected: ρ ≈ 0.909, Wq ≈ 90.9 min
  - Tolerance: ±10% with 30 replications × 10000 min
- M/M/2: λ=0.5, μ=0.4, 2 servers
  - Expected: ρ ≈ 0.625
- Probability routing: 50% branches, 10000 entities → 49-51%
- Batch/Separate: batch size 3, separate → 3 entities out per batch in

## Visual Fidelity Checklist
- [ ] Module shapes match Arena documentation
- [ ] Project Bar layout matches Arena panel structure
- [ ] Spreadsheet columns match Arena field names
- [ ] Dialog field names and order match Arena dialogs
- [ ] Run toolbar icons and labels match Arena
- [ ] Report tables use Arena-familiar category names

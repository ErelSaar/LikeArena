# CLAUDE.md — LikeArena Engineering Rules

## Project
LikeArena: browser-based Arena-style discrete-event simulation environment.
GitHub: https://github.com/ErelSaar/LikeArena.git

## Stack
- Frontend: React + TypeScript + Vite + React Flow + Tailwind CSS + Zustand + TanStack Table
- Backend: Python + FastAPI + SimPy + NumPy + SciPy
- Tests: Vitest + React Testing Library + Pytest + Playwright
- Model format: JSON
- Deployment: Vercel — the whole repo (GitHub main) deploys via Vercel Services (vercel.json): frontend/ (Vite) + backend/ (FastAPI), /api/* → backend

## Directory Layout
```
LikeArena/
  frontend/        # React app (Vite)
  backend/         # Python FastAPI app
  docs/            # Architecture and reference docs
  CLAUDE.md        # This file
  TASKS.md         # Current task tracking
```

## Engineering Rules
1. Never create decorative/fake/placeholder features.
2. Every module must be configurable, executable, tested, and reported.
3. Maintain TASKS.md with precise continuation checkpoint.
4. Never commit secrets, .env files, node_modules, __pycache__, or dist/.
5. Run tests before marking any feature complete.
6. Keep simulation results independent from animation frame rate.
7. Use deterministic seeds for reproducibility.
8. Document any deviation from Arena behavior in docs/ARENA_REFERENCE.md.

## Git
- Meaningful commits after each completed milestone.
- Push to main only when authorized by user.
- .gitignore covers node_modules, dist, __pycache__, .env, venv, *.pyc.

## Session Continuation
On each new session:
1. Read TASKS.md for the current checkpoint.
2. Read docs/FEATURE_MATRIX.md for status.
3. Continue from the next incomplete task.

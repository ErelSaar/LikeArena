"""
POST /api/simulate — Run the simulation model.
"""
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import Any

from ...engine.replication import run_replications

router = APIRouter()


class SimulateRequest(BaseModel):
    model: dict[str, Any]
    seed: int = 12345


class SimulateResponse(BaseModel):
    status: str
    events: list[dict[str, Any]]
    results: dict[str, Any]
    errors: list[str] = []


@router.post('/simulate', response_model=SimulateResponse)
async def simulate(request: SimulateRequest):
    """
    Run the Arena model simulation.
    Returns events (first replication animation log) and aggregated results.
    """
    model = request.model
    seed = request.seed

    # Basic validation
    nodes = model.get('nodes', [])
    edges = model.get('edges', [])

    if not nodes:
        raise HTTPException(
            status_code=422,
            detail='Model has no modules. Add at least one Create and one Dispose module.'
        )

    has_create = any(n['type'] == 'Create' for n in nodes)
    has_dispose = any(n['type'] == 'Dispose' for n in nodes)

    if not has_create:
        raise HTTPException(
            status_code=422,
            detail='Model requires at least one Create module.'
        )
    if not has_dispose:
        raise HTTPException(
            status_code=422,
            detail='Model requires at least one Dispose module.'
        )

    try:
        result = run_replications(model, base_seed=seed)
        return SimulateResponse(
            status='complete',
            events=result['events'],
            results=result['results'],
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

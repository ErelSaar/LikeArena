"""
POST /api/simulate — Check the model and run all replications.

Model errors (Check Model) and run-time modelling errors are returned as
HTTP 422 with ``detail = {"message", "errors": [{message, moduleId, severity}], "warnings"}``
so the editor can list them and locate the module.
"""
import os
from typing import Any, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from ...engine.engine import SimulationError, SimulationLimitError
from ...engine.model import ModelError
from ...engine.replication import animation_page, run_replications

router = APIRouter()

# Vercel functions are limited to 60 s (vercel.json maxDuration); stop earlier
# with a clear message instead of being killed.
TIME_LIMIT_SECONDS = float(os.environ.get('LIKEARENA_TIME_LIMIT', '45'))


class SimulateRequest(BaseModel):
    model: dict[str, Any]
    seed: Optional[int] = None   # overrides Run Setup seed when given
    logEvents: bool = True       # False: no animation event log (Process Analyzer scenario runs)


class SimulateResponse(BaseModel):
    status: str
    events: list[dict[str, Any]]
    eventsTruncated: bool = False
    results: dict[str, Any]
    warnings: list[dict[str, Any]] = []


def _fail(message: str, errors: list[dict[str, Any]], warnings: Optional[list[dict[str, Any]]] = None) -> HTTPException:
    return HTTPException(status_code=422, detail={'message': message, 'errors': errors, 'warnings': warnings or []})


@router.post('/simulate', response_model=SimulateResponse)
def simulate(request: SimulateRequest):
    # Plain `def`: FastAPI runs it in a worker thread, so a long run does not
    # block the event loop.
    try:
        result = run_replications(request.model, base_seed=request.seed, time_limit_seconds=TIME_LIMIT_SECONDS,
                                  log_events=request.logEvents)
    except ModelError as e:
        n = len(e.issues)
        raise _fail(f'The model has {n} error{"s" if n != 1 else ""}. Fix {"them" if n != 1 else "it"} and run again.',
                    [i.to_dict() for i in e.issues])
    except SimulationLimitError as e:
        raise _fail(str(e), [{'message': str(e), 'moduleId': None, 'severity': 'error'}])
    except SimulationError as e:
        raise _fail('The simulation stopped because of an error in the model.',
                    [{'message': str(e), 'moduleId': e.module_id, 'severity': 'error'}])
    return SimulateResponse(status='complete', **result)


class EventsRequest(BaseModel):
    model: dict[str, Any]
    seed: Optional[int] = None
    start: int = 0               # number of the first event wanted (the `next` of the previous page)


class EventsResponse(BaseModel):
    events: list[dict[str, Any]]
    next: Optional[int] = None   # None: the replication ended within this page


@router.post('/events', response_model=EventsResponse)
def events(request: EventsRequest):
    """The next page of the animation log of replication 1 (long runs are animated page by
    page while they play, beyond the first page returned by /api/simulate)."""
    try:
        page = animation_page(request.model, base_seed=request.seed, start=request.start,
                              time_limit_seconds=TIME_LIMIT_SECONDS)
    except ModelError as e:
        raise _fail('The model has errors.', [i.to_dict() for i in e.issues])
    except SimulationLimitError as e:
        raise _fail(str(e), [{'message': str(e), 'moduleId': None, 'severity': 'error'}])
    except SimulationError as e:
        raise _fail('The simulation stopped because of an error in the model.',
                    [{'message': str(e), 'moduleId': e.module_id, 'severity': 'error'}])
    return EventsResponse(**page)

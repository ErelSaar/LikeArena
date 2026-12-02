"""
POST /api/fit — Input Analyzer: fits distributions to sample data.
"""
from typing import Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from ...engine.input_analyzer import FitError, MAX_VALUES, fit_all, parse_values

router = APIRouter()


class FitRequest(BaseModel):
    values: Optional[list[float]] = Field(default=None, max_length=MAX_VALUES)
    text: Optional[str] = Field(default=None, max_length=5_000_000)
    intervals: Optional[int] = Field(default=None, ge=2, le=100)


@router.post('/fit')
def fit(request: FitRequest):
    try:
        values = request.values if request.values is not None else parse_values(request.text or '')
        return fit_all(values, request.intervals)
    except FitError as e:
        raise HTTPException(status_code=422, detail={'message': str(e)}) from None

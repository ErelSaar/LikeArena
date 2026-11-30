"""
POST /api/validate — Check Model: returns all errors and warnings without running.
"""
from typing import Any

from fastapi import APIRouter
from pydantic import BaseModel

from ...engine.model import compile_model

router = APIRouter()


class ValidateRequest(BaseModel):
    model: dict[str, Any]


class ValidationResult(BaseModel):
    valid: bool
    errors: list[dict[str, Any]]
    warnings: list[dict[str, Any]]


@router.post('/validate', response_model=ValidationResult)
def validate(request: ValidateRequest):
    _, errors, warnings = compile_model(request.model)
    return ValidationResult(valid=not errors, errors=[e.to_dict() for e in errors],
                            warnings=[w.to_dict() for w in warnings])

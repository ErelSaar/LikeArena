"""
POST /api/validate — Validate the model structure before simulation.
"""
from fastapi import APIRouter
from pydantic import BaseModel
from typing import Any

router = APIRouter()


class ValidateRequest(BaseModel):
    model: dict[str, Any]


class ValidationResult(BaseModel):
    valid: bool
    errors: list[str]
    warnings: list[str]


@router.post('/validate', response_model=ValidationResult)
async def validate(request: ValidateRequest):
    """Validate a model for simulation readiness."""
    errors: list[str] = []
    warnings: list[str] = []
    model = request.model
    nodes = model.get('nodes', [])
    edges = model.get('edges', [])
    data = model.get('dataModules', {})

    if not nodes:
        errors.append('Model has no modules.')

    has_create = any(n['type'] == 'Create' for n in nodes)
    has_dispose = any(n['type'] == 'Dispose' for n in nodes)

    if not has_create:
        errors.append('Model requires at least one Create module.')
    if not has_dispose:
        errors.append('Model requires at least one Dispose module.')

    # Check that Create modules have outgoing connections
    for node in nodes:
        if node['type'] == 'Create':
            has_out = any(e['source'] == node['id'] for e in edges)
            if not has_out:
                warnings.append(f"Create module '{node['config'].get('name', node['id'])}' has no outgoing connection.")

        if node['type'] == 'Dispose':
            has_in = any(e['target'] == node['id'] for e in edges)
            if not has_in:
                warnings.append(f"Dispose module '{node['config'].get('name', node['id'])}' has no incoming connection.")

    # Check Process resource references
    resource_names = {r['name'] for r in data.get('resources', [])}
    for node in nodes:
        if node['type'] == 'Process':
            for r in node['config'].get('resources', []):
                r_name = r.get('resourceName', '')
                if r_name and r_name not in resource_names:
                    errors.append(f"Process '{node['config'].get('name')}' references undefined resource '{r_name}'.")

    return ValidationResult(
        valid=len(errors) == 0,
        errors=errors,
        warnings=warnings,
    )

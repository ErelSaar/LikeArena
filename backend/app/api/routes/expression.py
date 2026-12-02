"""
POST /api/expression — live expression check and the names of the Expression Builder.

The dialogs send the model (with the dialog's unsaved changes) and the
expressions being typed; each is compiled exactly as Check Model compiles it,
so the error shown while typing is the error Check Model would report.
"""
from typing import Any, Optional

from fastapi import APIRouter
from pydantic import BaseModel, Field

from ...engine.expressions import ExpressionError, SymbolTable, compile_expression
from ...engine.model import build_symbols, station_name

router = APIRouter()


class ExpressionRequest(BaseModel):
    model: dict[str, Any]
    expressions: list[str] = Field(default_factory=list, max_length=100)


class ExpressionResult(BaseModel):
    expression: str
    error: Optional[str]


class VariableName(BaseModel):
    name: str
    rows: int
    columns: int


class ModelNames(BaseModel):
    variables: list[VariableName]
    attributes: list[str]
    queues: list[str]
    resources: list[str]
    counters: list[str]
    stations: list[str]
    sequences: list[str]


class ExpressionResponse(BaseModel):
    results: list[ExpressionResult]
    names: ModelNames


def _original_case(model: Any) -> dict[str, str]:
    """lower-case name -> how it is written in the model (first occurrence)."""
    out: dict[str, str] = {}

    def walk(x: Any) -> None:
        if isinstance(x, str):
            s = x.strip()
            if s and len(s) <= 200:
                out.setdefault(s.lower(), s)
        elif isinstance(x, dict):
            for v in x.values():
                walk(v)
        elif isinstance(x, list):
            for v in x:
                walk(v)
    walk(model)
    return out


def _display(key: str, original: dict[str, str]) -> str:
    if key in original:
        return original[key]
    base, dot, suffix = key.rpartition('.')
    if dot and suffix.startswith('queue'):      # 'process 1.queue', 'match 1.queue2'
        return f"{_display(base, original)}.Queue{suffix[len('queue'):]}"
    return key


def _names(model: dict[str, Any], sym: SymbolTable) -> ModelNames:
    original = _original_case(model)
    show = lambda keys: sorted((_display(k, original) for k in keys), key=str.lower)  # noqa: E731
    stations: list[str] = []
    for n in model.get('nodes') or []:
        if isinstance(n, dict) and n.get('type') == 'Station':
            st = station_name(n.get('config') or {})
            if st and st.lower() not in (s.lower() for s in stations):
                stations.append(st)
    dm = model.get('dataModules') or {}
    sequences = [str(s.get('name')).strip() for s in dm.get('sequences') or [] if isinstance(s, dict) and s.get('name')]
    return ModelNames(
        variables=[VariableName(name=_display(k, original), rows=r, columns=c)
                   for k, (r, c) in sorted(sym.variables.items())],
        attributes=show(sym.attributes - set(sym.variables)),
        queues=show(sym.queues),
        resources=show(sym.resources),
        counters=show(sym.counters),
        stations=stations,
        sequences=sequences,
    )


@router.post('/expression', response_model=ExpressionResponse)
def check_expressions(request: ExpressionRequest):
    try:
        symbols: Optional[SymbolTable] = build_symbols(request.model)
    except (ValueError, TypeError, AttributeError):
        symbols = None  # a malformed model: check the syntax only
    results = []
    for text in request.expressions:
        try:
            compile_expression(text, symbols)
            error = None
        except ExpressionError as e:
            error = str(e)
        results.append(ExpressionResult(expression=text, error=error))
    return ExpressionResponse(results=results, names=_names(request.model, symbols or SymbolTable()))

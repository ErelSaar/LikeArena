"""
Distributions for LikeArena module fields (Create interarrival time, Process
delay, ...). A distribution dict from the model is compiled once into a
callable; sampling uses the same Arena parameter conventions as the
expression functions (see expressions.sample_distribution):

  EXPO(Mean)  NORM(Mean, StdDev)  TRIA(Min, Mode, Max)  UNIF(Min, Max)
  WEIB(Beta=scale, Alpha=shape)   ERLA(ExpoMean, k)     LOGN(LogMean, LogStd)*
  BETA(Beta, Alpha)               GAMM(Beta=scale, Alpha=shape)

* As in Arena, LOGN's parameters are the mean and standard deviation of the
  lognormal variable itself (not of the underlying normal).
"""
from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any, Callable, Optional

import numpy as np

from .expressions import (
    ExpressionError, SymbolTable, compile_expression, sample_distribution,
)

TIME_UNITS = ('Seconds', 'Minutes', 'Hours', 'Days')


def time_unit_factor(from_unit: str, to_unit: str, hours_per_day: float = 24.0) -> float:
    """Factor converting a duration in ``from_unit`` to ``to_unit``.
    A day has ``hours_per_day`` hours (Arena Run Setup > Hours Per Day)."""
    seconds = {'Seconds': 1.0, 'Minutes': 60.0, 'Hours': 3600.0, 'Days': hours_per_day * 3600.0}
    if from_unit not in seconds or to_unit not in seconds:
        raise ValueError(f'Unknown time unit: {from_unit if from_unit not in seconds else to_unit}')
    return seconds[from_unit] / seconds[to_unit]


def _num(dist: dict[str, Any], key: str, default: float) -> float:
    v = dist.get(key)
    if v is None or v == '':
        return default
    try:
        return float(v)
    except (TypeError, ValueError):
        raise ExpressionError(f"'{key}' must be a number, got {v!r}") from None


# dict type -> (expression function name, parameter keys with defaults)
_PARAMS: dict[str, tuple[str, list[tuple[str, float]]]] = {
    'EXPO': ('expo', [('mean', 1.0)]),
    'NORM': ('norm', [('mean', 0.0), ('stdDev', 1.0)]),
    'TRIA': ('tria', [('min', 0.0), ('mode', 5.0), ('max', 10.0)]),
    'UNIF': ('unif', [('min', 0.0), ('max', 1.0)]),
    'WEIB': ('weib', [('scale', 1.0), ('shape', 1.0)]),
    'ERLA': ('erla', [('expMean', 1.0), ('kValue', 1.0)]),
    'LOGN': ('logn', [('logMean', 1.0), ('logStdDev', 1.0)]),
    'BETA': ('beta', [('beta', 1.0), ('alpha', 1.0)]),
    'GAMM': ('gamm', [('scale', 1.0), ('shape', 1.0)]),
}

Sampler = Callable[[Any, Any], float]   # (eval context, entity) -> value in the distribution's units


@dataclass
class CompiledDistribution:
    kind: str
    units: Optional[str]
    sample: Sampler
    schedule_name: Optional[str] = None
    constant: Optional[float] = None


def compile_distribution(dist: dict[str, Any], symbols: Optional[SymbolTable] = None) -> CompiledDistribution:
    """Validates a distribution dict and returns a sampler. Raises ExpressionError."""
    if not isinstance(dist, dict):
        raise ExpressionError('Missing distribution')
    kind = dist.get('type', 'Constant')
    units = dist.get('units')
    if units is not None and units not in TIME_UNITS:
        raise ExpressionError(f'Unknown time unit {units!r}')

    if kind == 'Constant':
        v = _num(dist, 'value', 0.0)
        return CompiledDistribution(kind, units, lambda c, e: v, constant=v)
    if kind == 'Expression':
        expr = compile_expression(dist.get('expression') or '', symbols)
        return CompiledDistribution(kind, units, expr.fn, constant=expr.constant)
    if kind == 'Schedule':
        name = (dist.get('scheduleName') or '').strip()
        if not name:
            raise ExpressionError('Schedule name is required')
        return CompiledDistribution(kind, units, lambda c, e: 0.0, schedule_name=name)
    if kind not in _PARAMS:
        raise ExpressionError(f'Unknown distribution type {kind!r}')

    fname, keys = _PARAMS[kind]
    args = tuple(_num(dist, k, d) for k, d in keys)
    # Validate parameters once with a throw-away generator.
    sample_distribution(np.random.default_rng(0), fname, args)
    return CompiledDistribution(kind, units, lambda c, e: sample_distribution(c.rng, fname, args))


class _RngOnly:
    def __init__(self, rng: np.random.Generator):
        self.rng = rng


class DistributionSampler:
    """Stand-alone sampler for distribution dicts (no expressions referencing
    model state). Negative samples are truncated to 0, as for delays."""

    def __init__(self, rng: np.random.Generator):
        self.rng = rng

    def sample(self, dist: dict[str, Any], factor: float = 1.0) -> float:
        try:
            compiled = compile_distribution(dist)
        except ExpressionError as e:
            raise ValueError(str(e)) from None
        value = compiled.sample(_RngOnly(self.rng), None)
        if math.isnan(value):
            raise ValueError('Distribution produced NaN')
        return max(0.0, value) * factor

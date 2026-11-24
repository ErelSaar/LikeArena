"""
Multi-replication runner for LikeArena.
Runs N independent replications with different seeds and aggregates results.
"""
from __future__ import annotations
import math
from typing import Any

from .engine import SimulationEngine


def run_replications(model: dict[str, Any], base_seed: int = 12345) -> dict[str, Any]:
    """Run all configured replications and return aggregated results."""
    n_reps = int(model.get('runSetup', {}).get('replications', 1))
    all_rep_results = []
    all_events = []

    for rep in range(n_reps):
        seed = base_seed + rep * 1000
        engine = SimulationEngine(model, seed=seed)
        result = engine.run(replication=rep + 1)
        all_rep_results.append(result)
        if rep == 0:
            # Only keep events from first replication for animation
            all_events = engine.events

    # Aggregate across replications
    summary = aggregate_results(all_rep_results)

    return {
        'events': all_events,
        'results': {
            'replications': all_rep_results,
            'summary': summary,
        }
    }


def aggregate_results(reps: list[dict[str, Any]]) -> dict[str, Any]:
    """Aggregate replication results into summary statistics with half-widths."""
    if not reps:
        return {'entities': [], 'resources': [], 'queues': []}

    n = len(reps)

    # Aggregate entity stats
    entity_names = {e['name'] for rep in reps for e in rep.get('entities', [])}
    entity_summary = []
    for name in entity_names:
        vals = [e for rep in reps for e in rep.get('entities', []) if e['name'] == name]
        if not vals:
            continue
        entity_summary.append({
            'name': name,
            'numberIn': round(sum(v['numberIn'] for v in vals) / n),
            'numberOut': round(sum(v['numberOut'] for v in vals) / n),
            'avgTimeInSystem': _mean([v['avgTimeInSystem'] for v in vals]),
            'avgWaitTime': _mean([v['avgWaitTime'] for v in vals]),
            'avgVATime': _mean([v['avgVATime'] for v in vals]),
            'avgNVATime': _mean([v['avgNVATime'] for v in vals]),
            'avgTransferTime': _mean([v['avgTransferTime'] for v in vals]),
            'avgOtherTime': _mean([v['avgOtherTime'] for v in vals]),
            'wip': _mean([v['wip'] for v in vals]),
            'halfWidthTimeInSystem': _half_width([v['avgTimeInSystem'] for v in vals]),
        })

    # Aggregate resource stats
    resource_names = {r['name'] for rep in reps for r in rep.get('resources', [])}
    resource_summary = []
    for name in resource_names:
        vals = [r for rep in reps for r in rep.get('resources', []) if r['name'] == name]
        if not vals:
            continue
        resource_summary.append({
            'name': name,
            'scheduledUtilization': _mean([v['scheduledUtilization'] for v in vals]),
            'numberBusy': _mean([v['numberBusy'] for v in vals]),
            'numberScheduled': vals[0]['numberScheduled'],
            'instantaneousUtil': 0.0,
            'avgTimePerUse': 0.0,
            'numberSeized': round(sum(v['numberSeized'] for v in vals) / n),
            'numberPreempted': 0,
            'halfWidthUtil': _half_width([v['scheduledUtilization'] for v in vals]),
        })

    # Aggregate queue stats
    queue_names = {q['name'] for rep in reps for q in rep.get('queues', [])}
    queue_summary = []
    for name in queue_names:
        vals = [q for rep in reps for q in rep.get('queues', []) if q['name'] == name]
        if not vals:
            continue
        queue_summary.append({
            'name': name,
            'avgNumberWaiting': _mean([v['avgNumberWaiting'] for v in vals]),
            'avgTimeWaiting': _mean([v['avgTimeWaiting'] for v in vals]),
            'maxNumberWaiting': max(v['maxNumberWaiting'] for v in vals),
            'maxTimeWaiting': max(v['maxTimeWaiting'] for v in vals),
            'numberWaiting': 0,
            'halfWidthNumberWaiting': _half_width([v['avgNumberWaiting'] for v in vals]),
            'halfWidthTimeWaiting': _half_width([v['avgTimeWaiting'] for v in vals]),
        })

    return {
        'entities': entity_summary,
        'resources': resource_summary,
        'queues': queue_summary,
    }


def _mean(values: list[float]) -> float:
    if not values:
        return 0.0
    return sum(values) / len(values)


def _half_width(values: list[float], confidence: float = 0.95) -> float:
    """
    Compute half-width of confidence interval using t-distribution.
    Returns 0 if fewer than 2 observations.
    """
    n = len(values)
    if n < 2:
        return 0.0
    mean = _mean(values)
    variance = sum((x - mean) ** 2 for x in values) / (n - 1)
    std = math.sqrt(variance)
    # t critical value for 95% CI (two-tailed)
    # Using approximation for t_{n-1, 0.025}
    t_crit = _t_critical(n - 1, (1 - confidence) / 2)
    return t_crit * std / math.sqrt(n)


def _t_critical(df: int, alpha: float) -> float:
    """
    Approximate t critical value using Wilson-Hilferty approximation.
    For typical simulation use (df >= 2).
    """
    if df <= 0:
        return 1.96
    # Use scipy if available, otherwise approximate
    try:
        from scipy import stats
        return float(stats.t.ppf(1 - alpha, df))
    except ImportError:
        # Fallback to normal approximation for large df
        if df >= 30:
            return 1.96
        # Simple lookup for common values
        t_table = {
            1: 12.706, 2: 4.303, 3: 3.182, 4: 2.776, 5: 2.571,
            6: 2.447, 7: 2.365, 8: 2.306, 9: 2.262, 10: 2.228,
            15: 2.131, 20: 2.086, 25: 2.060, 29: 2.045,
        }
        for k in sorted(t_table.keys(), reverse=True):
            if df >= k:
                return t_table[k]
        return 12.706

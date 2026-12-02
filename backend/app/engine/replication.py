"""
Multi-replication runner.

Each replication gets an independent random-number stream derived from the
Run Setup seed (numpy SeedSequence.spawn), so results are reproducible for a
given seed and replications are statistically independent.
"""
from __future__ import annotations

import time
from typing import Any, Optional

import numpy as np

from .engine import Replication
from .model import ModelError, compile_model
from .statistics import summarize

CATEGORIES = ('system', 'entities', 'processes', 'queues', 'resources', 'transporters', 'conveyors', 'tallies', 'counters',
              'variables', 'frequencies')
HISTOGRAM_BINS = 20
MAX_DISTINCT_VALUES = 40


def run_replications(model: dict[str, Any], base_seed: Optional[int] = None,
                     time_limit_seconds: Optional[float] = None,
                     max_steps: Optional[int] = None, log_events: bool = True) -> dict[str, Any]:
    """Compiles and runs all replications. Raises ModelError for model errors
    and SimulationError for errors found while running. ``log_events=False``
    skips the animation event log of replication 1 (scenario runs)."""
    cm, errors, warnings = compile_model(model)
    if cm is None:
        raise ModelError(errors)

    seed = cm.run.seed if base_seed is None else int(base_seed)
    streams = np.random.SeedSequence(seed).spawn(cm.run.replications)
    deadline = time.monotonic() + time_limit_seconds if time_limit_seconds else None

    reps: list[dict[str, Any]] = []
    raws: list[dict[str, Any]] = []
    events: list[dict[str, Any]] = []
    truncated = False
    run_warnings: set[str] = set()
    for i, ss in enumerate(streams):
        kwargs: dict[str, Any] = {'log_events': log_events and i == 0, 'deadline': deadline}
        if max_steps:
            kwargs['max_steps'] = max_steps
        rep = Replication(cm, np.random.default_rng(ss), i + 1, **kwargs)
        reps.append(rep.run())
        raws.append(reps[-1].pop('_raw'))
        run_warnings |= rep.warnings
        if i == 0:
            events, truncated = rep.events, rep.events_truncated

    return {
        'events': events,
        'eventsTruncated': truncated,
        'warnings': [w.to_dict() for w in warnings] + [{'message': m, 'moduleId': None, 'severity': 'warning'}
                                                       for m in sorted(run_warnings)],
        'results': {
            'replications': len(reps),
            'baseTimeUnit': cm.run.base_unit,
            'replicationLength': None if cm.run.length == float('inf') else cm.run.length,
            'warmup': cm.run.warmup,
            'seed': seed,
            'endTimes': [r['endTime'] for r in reps],
            'summary': aggregate_results(reps),
            'histograms': build_histograms(raws),
            'perReplication': reps,
        },
    }


def animation_page(model: dict[str, Any], base_seed: Optional[int] = None, start: int = 0,
                   time_limit_seconds: Optional[float] = None,
                   max_steps: Optional[int] = None) -> dict[str, Any]:
    """The animation events of replication 1 from event number ``start`` on (a page of at
    most MAX_EVENTS_LOGGED). Replication 1 is re-run with the same random stream as
    run_replications, so the pages continue the log of /api/simulate exactly; the run stops
    as soon as the page is full. ``next`` is the number of the first event of the next
    page, or None when the replication ended within this page."""
    cm, errors, _warnings = compile_model(model)
    if cm is None:
        raise ModelError(errors)
    seed = cm.run.seed if base_seed is None else int(base_seed)
    stream = np.random.SeedSequence(seed).spawn(cm.run.replications)[0]
    kwargs: dict[str, Any] = {'log_events': True, 'log_skip': max(0, int(start)), 'stop_when_log_full': True,
                              'deadline': time.monotonic() + time_limit_seconds if time_limit_seconds else None}
    if max_steps:
        kwargs['max_steps'] = max_steps
    rep = Replication(cm, np.random.default_rng(stream), 1, **kwargs)
    rep.run()
    return {'events': rep.events, 'next': start + len(rep.events) if rep.events_truncated else None}


def aggregate_results(reps: list[dict[str, Any]]) -> dict[str, list[dict[str, Any]]]:
    """For every category / element / statistic: average, half width and
    min/max of the replication values (Arena Category Overview)."""
    summary: dict[str, list[dict[str, Any]]] = {}
    for cat in CATEGORIES:
        names: list[str] = []
        for r in reps:
            for name in r.get(cat, {}):
                if name not in names:
                    names.append(name)
        rows = []
        for name in names:
            stat_names: list[str] = []
            for r in reps:
                for s in r.get(cat, {}).get(name, {}):
                    if s not in stat_names:
                        stat_names.append(s)
            stats = {}
            for s in stat_names:
                values = [r[cat][name][s] for r in reps
                          if name in r.get(cat, {}) and r[cat][name].get(s) is not None]
                stats[s] = summarize(values)
            rows.append({'name': name, 'stats': stats})
        summary[cat] = rows
    return summary


def build_histograms(raws: list[dict[str, Any]]) -> dict[str, Any]:
    """Histograms pooled over all replications (Arena Output Analyzer style):

    * tallies: observations in equal-width bins between the minimum and maximum
    * variables with Report Statistics: share of time at each value (Arena
      "Frequency" statistic), binned when there are many distinct values.
    """
    tallies: dict[str, Any] = {}
    names = []
    for r in raws:
        for n in r['tallies']:
            if n not in names:
                names.append(n)
    for name in names:
        obs = [x for r in raws for x in r['tallies'].get(name, [])]
        if not obs:
            continue
        lo, hi = min(obs), max(obs)
        if hi == lo:
            bins = [{'from': lo, 'to': hi, 'count': len(obs)}]
        else:
            width = (hi - lo) / HISTOGRAM_BINS
            counts = [0] * HISTOGRAM_BINS
            for x in obs:
                counts[min(HISTOGRAM_BINS - 1, int((x - lo) / width))] += 1
            bins = [{'from': lo + i * width, 'to': lo + (i + 1) * width, 'count': c} for i, c in enumerate(counts)]
        tallies[name] = {'observations': len(obs), 'bins': bins}

    variables: dict[str, Any] = {}
    vnames = []
    for r in raws:
        for n in r['frequencies']:
            if n not in vnames:
                vnames.append(n)
    for name in vnames:
        pooled: dict[float, float] = {}
        for r in raws:
            for value, dt in r['frequencies'].get(name, {}).items():
                pooled[value] = pooled.get(value, 0.0) + dt
        total = sum(pooled.values())
        if total <= 0:
            continue
        if len(pooled) <= MAX_DISTINCT_VALUES:
            rows = [{'from': v, 'to': v, 'percent': 100 * dt / total} for v, dt in sorted(pooled.items())]
        else:
            lo, hi = min(pooled), max(pooled)
            width = (hi - lo) / HISTOGRAM_BINS
            acc = [0.0] * HISTOGRAM_BINS
            for v, dt in pooled.items():
                acc[min(HISTOGRAM_BINS - 1, int((v - lo) / width))] += dt
            rows = [{'from': lo + i * width, 'to': lo + (i + 1) * width, 'percent': 100 * a / total} for i, a in enumerate(acc)]
        variables[name] = {'bins': rows}
    return {'tallies': tallies, 'variables': variables}

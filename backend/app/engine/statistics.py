"""
Statistics collector for LikeArena.
Implements both time-weighted (area-under-curve) and observation-based statistics.
Tracks entity, resource, and queue statistics per replication.
"""
from __future__ import annotations
import math
from dataclasses import dataclass, field
from typing import Optional


@dataclass
class TimeWeightedStat:
    """Tracks a time-weighted average (e.g., queue length, WIP, resource busy)."""
    _last_time: float = 0.0
    _last_value: float = 0.0
    _area: float = 0.0
    _start_time: float = 0.0
    _warmup: float = 0.0
    _active: bool = False

    def start(self, sim_time: float, warmup: float = 0.0) -> None:
        self._start_time = sim_time
        self._warmup = warmup
        self._last_time = sim_time
        self._last_value = 0.0
        self._area = 0.0
        self._active = True

    def update(self, sim_time: float, new_value: float) -> None:
        if not self._active:
            return
        effective_time = sim_time - self._warmup
        effective_last = self._last_time - self._warmup
        if effective_last >= 0:
            dt = max(0.0, effective_time - effective_last)
            self._area += self._last_value * dt
        self._last_time = sim_time
        self._last_value = new_value

    def mean(self, end_time: float) -> float:
        self.update(end_time, self._last_value)
        effective_duration = end_time - max(self._start_time, self._warmup)
        if effective_duration <= 0:
            return 0.0
        return self._area / effective_duration


@dataclass
class ObservationStat:
    """Tracks observation-based statistics (e.g., time in system, wait time)."""
    _observations: list[float] = field(default_factory=list)
    _warmup: float = 0.0

    def start(self, warmup: float = 0.0) -> None:
        self._observations = []
        self._warmup = warmup

    def record(self, value: float, sim_time: Optional[float] = None) -> None:
        """Record an observation. sim_time used to filter warmup entities."""
        if sim_time is None or sim_time >= self._warmup:
            self._observations.append(value)

    def n(self) -> int:
        return len(self._observations)

    def mean(self) -> float:
        if not self._observations:
            return 0.0
        return sum(self._observations) / len(self._observations)

    def minimum(self) -> float:
        return min(self._observations) if self._observations else 0.0

    def maximum(self) -> float:
        return max(self._observations) if self._observations else 0.0

    def std(self) -> float:
        if len(self._observations) < 2:
            return 0.0
        mean = self.mean()
        variance = sum((x - mean) ** 2 for x in self._observations) / (len(self._observations) - 1)
        return math.sqrt(variance)


class EntityStatCollector:
    def __init__(self, name: str):
        self.name = name
        self.number_in: int = 0
        self.number_out: int = 0
        self.time_in_system = ObservationStat()
        self.wait_time = ObservationStat()
        self.va_time = ObservationStat()
        self.nva_time = ObservationStat()
        self.transfer_time = ObservationStat()
        self.other_time = ObservationStat()
        self.wip = TimeWeightedStat()

    def start(self, sim_time: float, warmup: float = 0.0) -> None:
        self.number_in = 0
        self.number_out = 0
        self.time_in_system.start(warmup)
        self.wait_time.start(warmup)
        self.va_time.start(warmup)
        self.nva_time.start(warmup)
        self.transfer_time.start(warmup)
        self.other_time.start(warmup)
        self.wip.start(sim_time, warmup)

    def entity_created(self, sim_time: float) -> None:
        self.number_in += 1
        current = self.wip._last_value + 1
        self.wip.update(sim_time, current)

    def entity_disposed(self, sim_time: float, times: dict[str, float]) -> None:
        self.number_out += 1
        current = max(0, self.wip._last_value - 1)
        self.wip.update(sim_time, current)
        self.time_in_system.record(times.get('total', 0), sim_time)
        self.wait_time.record(times.get('wait', 0), sim_time)
        self.va_time.record(times.get('va', 0), sim_time)
        self.nva_time.record(times.get('nva', 0), sim_time)

    def to_dict(self, end_time: float) -> dict:
        return {
            'name': self.name,
            'numberIn': self.number_in,
            'numberOut': self.number_out,
            'avgTimeInSystem': self.time_in_system.mean(),
            'avgWaitTime': self.wait_time.mean(),
            'avgVATime': self.va_time.mean(),
            'avgNVATime': self.nva_time.mean(),
            'avgTransferTime': self.transfer_time.mean(),
            'avgOtherTime': self.other_time.mean(),
            'wip': self.wip.mean(end_time),
        }


class ResourceStatCollector:
    def __init__(self, name: str, capacity: int):
        self.name = name
        self.capacity = capacity
        self.number_seized: int = 0
        self.busy = TimeWeightedStat()

    def start(self, sim_time: float, warmup: float = 0.0) -> None:
        self.number_seized = 0
        self.busy.start(sim_time, warmup)

    def seize(self, sim_time: float, current_busy: int) -> None:
        self.number_seized += 1
        self.busy.update(sim_time, current_busy)

    def release(self, sim_time: float, current_busy: int) -> None:
        self.busy.update(sim_time, current_busy)

    def to_dict(self, end_time: float) -> dict:
        avg_busy = self.busy.mean(end_time)
        sched_util = avg_busy / self.capacity if self.capacity > 0 else 0
        return {
            'name': self.name,
            'scheduledUtilization': min(1.0, sched_util),
            'numberBusy': avg_busy,
            'numberScheduled': float(self.capacity),
            'instantaneousUtil': 0.0,  # snapshot at end
            'avgTimePerUse': 0.0,
            'numberSeized': self.number_seized,
            'numberPreempted': 0,
        }


class QueueStatCollector:
    def __init__(self, name: str):
        self.name = name
        self.queue_length = TimeWeightedStat()
        self.wait_times = ObservationStat()
        self.max_length: int = 0

    def start(self, sim_time: float, warmup: float = 0.0) -> None:
        self.queue_length.start(sim_time, warmup)
        self.wait_times.start(warmup)
        self.max_length = 0

    def entity_joined(self, sim_time: float, new_length: int) -> None:
        self.queue_length.update(sim_time, new_length)
        self.max_length = max(self.max_length, new_length)

    def entity_left(self, sim_time: float, wait_time: float, new_length: int) -> None:
        self.queue_length.update(sim_time, new_length)
        self.wait_times.record(wait_time, sim_time)

    def to_dict(self, end_time: float) -> dict:
        return {
            'name': self.name,
            'avgNumberWaiting': self.queue_length.mean(end_time),
            'avgTimeWaiting': self.wait_times.mean(),
            'maxNumberWaiting': self.max_length,
            'maxTimeWaiting': self.wait_times.maximum(),
            'numberWaiting': int(self.queue_length._last_value),
        }


class CounterStat:
    def __init__(self, name: str):
        self.name = name
        self.count: int = 0

    def increment(self) -> None:
        self.count += 1

    def to_dict(self) -> dict:
        return {'name': self.name, 'count': self.count}


class TallyStat:
    def __init__(self, name: str):
        self.name = name
        self.obs = ObservationStat()

    def start(self, warmup: float = 0.0) -> None:
        self.obs.start(warmup)

    def record(self, value: float, sim_time: float) -> None:
        self.obs.record(value, sim_time)

    def to_dict(self) -> dict:
        return {
            'name': self.name,
            'mean': self.obs.mean(),
            'min': self.obs.minimum(),
            'max': self.obs.maximum(),
            'n': self.obs.n(),
        }

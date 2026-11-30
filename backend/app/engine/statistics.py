"""
Statistics for LikeArena, following Arena's three kinds of statistics:

* Tally            — observations (e.g. waiting time of each entity)
* TimePersistent   — time-weighted values (e.g. number in queue, number busy)
* Counter          — counts / sums (e.g. number out)

At the end of the warm-up period every statistic is cleared (Arena behaviour):
observations and counts are discarded and time-weighted averages restart from
the current value.

Across replications Arena's Category Overview reports, for every statistic, the
average over replications, the 95% half width, and the minimum and maximum of
the replication averages (see ``summarize``).
"""
from __future__ import annotations

import math
from typing import Optional


class Tally:
    __slots__ = ('n', 'total', 'minimum', 'maximum')

    def __init__(self) -> None:
        self.clear()

    def clear(self) -> None:
        self.n = 0
        self.total = 0.0
        self.minimum = math.inf
        self.maximum = -math.inf

    def record(self, value: float) -> None:
        self.n += 1
        self.total += value
        if value < self.minimum:
            self.minimum = value
        if value > self.maximum:
            self.maximum = value

    def mean(self) -> float:
        return self.total / self.n if self.n else 0.0


class TimePersistent:
    __slots__ = ('value', 'area', 'last_time', 'start_time', 'minimum', 'maximum')

    def __init__(self, time: float = 0.0, value: float = 0.0) -> None:
        self.value = value
        self.area = 0.0
        self.last_time = time
        self.start_time = time
        self.minimum = value
        self.maximum = value

    def update(self, time: float, value: float) -> None:
        if time > self.last_time:
            self.area += self.value * (time - self.last_time)
            self.last_time = time
        self.value = value
        if value < self.minimum:
            self.minimum = value
        if value > self.maximum:
            self.maximum = value

    def add(self, time: float, delta: float) -> None:
        self.update(time, self.value + delta)

    def clear(self, time: float) -> None:
        self.area = 0.0
        self.last_time = time
        self.start_time = time
        self.minimum = self.value
        self.maximum = self.value

    def mean(self, end_time: float) -> float:
        area = self.area + self.value * max(0.0, end_time - self.last_time)
        duration = end_time - self.start_time
        return area / duration if duration > 0 else self.value


class Counter:
    __slots__ = ('value',)

    def __init__(self) -> None:
        self.value = 0.0

    def add(self, amount: float = 1.0) -> None:
        self.value += amount

    def clear(self) -> None:
        self.value = 0.0


def t_critical(df: int, confidence: float = 0.95) -> float:
    from scipy import stats
    return float(stats.t.ppf(1 - (1 - confidence) / 2, df))


def summarize(values: list[float]) -> dict[str, Optional[float]]:
    """Arena Category Overview columns for one statistic across replications.

    ``halfWidth`` is None ("Insufficient") with fewer than 2 replications.
    """
    n = len(values)
    if n == 0:
        return {'average': None, 'halfWidth': None, 'minimum': None, 'maximum': None}
    mean = sum(values) / n
    hw: Optional[float] = None
    if n >= 2:
        var = sum((x - mean) ** 2 for x in values) / (n - 1)
        hw = t_critical(n - 1) * math.sqrt(var) / math.sqrt(n)
    return {'average': mean, 'halfWidth': hw, 'minimum': min(values), 'maximum': max(values)}

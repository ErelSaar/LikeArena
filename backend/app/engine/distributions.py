"""
Distribution sampler for LikeArena simulation engine.
Supports all Arena distribution types: EXPO, NORM, TRIA, UNIF, WEIB, ERLA, LOGN, BETA, GAMM, Constant.
Deterministic given a seeded numpy RNG.
"""
import math
import numpy as np
from typing import Any


class DistributionSampler:
    def __init__(self, rng: np.random.Generator):
        self.rng = rng

    def sample(self, dist: dict[str, Any], time_unit_factor: float = 1.0) -> float:
        """
        Sample a value from the given distribution dict.
        time_unit_factor converts from distribution's units to simulation base units.
        Returns a non-negative float (truncated at 0 to prevent negative delays).
        """
        dtype = dist.get('type', 'Constant')
        result = self._sample_raw(dist, dtype)
        # Negative delays are invalid; truncate at 0
        result = max(0.0, result)
        return result * time_unit_factor

    def _sample_raw(self, dist: dict[str, Any], dtype: str) -> float:
        if dtype == 'Constant':
            return float(dist.get('value', 0) or 0)

        elif dtype == 'EXPO':
            mean = float(dist.get('mean', 1) or 1)
            if mean <= 0:
                raise ValueError(f"EXPO mean must be positive, got {mean}")
            return float(self.rng.exponential(mean))

        elif dtype == 'NORM':
            mean = float(dist.get('mean', 0) or 0)
            std = float(dist.get('stdDev') or dist.get('std_dev', 1) or 1)
            if std < 0:
                raise ValueError(f"NORM stdDev must be non-negative, got {std}")
            return float(self.rng.normal(mean, std))

        elif dtype == 'TRIA':
            lo = float(dist.get('min', 0) or 0)
            mode = float(dist.get('mode', 5) or 5)
            hi = float(dist.get('max', 10) or 10)
            if not (lo <= mode <= hi):
                raise ValueError(f"TRIA requires min <= mode <= max, got {lo}, {mode}, {hi}")
            return float(self.rng.triangular(lo, mode, hi))

        elif dtype == 'UNIF':
            lo = float(dist.get('min', 0) or 0)
            hi = float(dist.get('max', 1) or 1)
            if lo >= hi:
                raise ValueError(f"UNIF requires min < max, got {lo}, {hi}")
            return float(self.rng.uniform(lo, hi))

        elif dtype == 'WEIB':
            scale = float(dist.get('scale', 1) or 1)
            shape = float(dist.get('shape', 1) or 1)
            if scale <= 0 or shape <= 0:
                raise ValueError(f"WEIB scale and shape must be positive")
            # numpy weibull is shape-only; multiply by scale
            return float(scale * self.rng.weibull(shape))

        elif dtype == 'ERLA':
            # Erlang = sum of k independent Exponential(expMean) RVs
            exp_mean = float(dist.get('expMean') or dist.get('exp_mean', 1) or 1)
            k = int(dist.get('kValue') or dist.get('k_value', 1) or 1)
            if exp_mean <= 0:
                raise ValueError(f"ERLA expMean must be positive")
            if k < 1:
                raise ValueError(f"ERLA k must be >= 1")
            return float(np.sum(self.rng.exponential(exp_mean, size=k)))

        elif dtype == 'LOGN':
            # Arena LOGN(LogMean, LogStdDev): parameters are mean and std dev of the
            # underlying normal distribution (mu, sigma in numpy terms)
            log_mean = float(dist.get('logMean') or dist.get('log_mean', 0) or 0)
            log_std = float(dist.get('logStdDev') or dist.get('log_std_dev', 1) or 1)
            if log_std <= 0:
                raise ValueError(f"LOGN logStdDev must be positive")
            return float(self.rng.lognormal(log_mean, log_std))

        elif dtype == 'BETA':
            alpha = float(dist.get('alpha', 1) or 1)
            beta = float(dist.get('beta', 1) or 1)
            if alpha <= 0 or beta <= 0:
                raise ValueError(f"BETA alpha and beta must be positive")
            return float(self.rng.beta(alpha, beta))

        elif dtype == 'GAMM':
            # GAMM(scale, shape): numpy uses shape (k) and scale
            scale = float(dist.get('scale', 1) or 1)
            shape = float(dist.get('shape', 1) or 1)
            if scale <= 0 or shape <= 0:
                raise ValueError(f"GAMM scale and shape must be positive")
            return float(self.rng.gamma(shape, scale))

        elif dtype == 'Expression':
            # For now, return 0 and log a warning
            # Full expression parsing is in expressions.py
            return 0.0

        elif dtype == 'Schedule':
            # Schedule-based arrivals handled by the engine separately
            return 0.0

        else:
            raise ValueError(f"Unknown distribution type: {dtype}")


def time_unit_factor(from_unit: str, to_unit: str) -> float:
    """Convert from_unit to to_unit."""
    factors = {
        'Seconds': 1.0,
        'Minutes': 60.0,
        'Hours': 3600.0,
        'Days': 86400.0,
    }
    f = factors.get(from_unit, 60.0)
    t = factors.get(to_unit, 60.0)
    return f / t

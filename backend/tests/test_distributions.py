"""Tests for the distribution sampler."""
import pytest
import numpy as np
from app.engine.distributions import DistributionSampler, time_unit_factor


@pytest.fixture
def sampler():
    rng = np.random.default_rng(42)
    return DistributionSampler(rng)


def test_constant(sampler):
    result = sampler.sample({'type': 'Constant', 'value': 5.0})
    assert result == 5.0


def test_expo_positive(sampler):
    for _ in range(100):
        result = sampler.sample({'type': 'EXPO', 'mean': 10.0})
        assert result >= 0


def test_expo_mean(sampler):
    rng = np.random.default_rng(1)
    s = DistributionSampler(rng)
    samples = [s.sample({'type': 'EXPO', 'mean': 10.0}) for _ in range(10000)]
    assert abs(np.mean(samples) - 10.0) < 0.5  # Within 0.5 of mean


def test_norm(sampler):
    rng = np.random.default_rng(2)
    s = DistributionSampler(rng)
    samples = [s.sample({'type': 'NORM', 'mean': 5.0, 'stdDev': 1.0}) for _ in range(10000)]
    assert abs(np.mean(samples) - 5.0) < 0.1


def test_tria(sampler):
    rng = np.random.default_rng(3)
    s = DistributionSampler(rng)
    samples = [s.sample({'type': 'TRIA', 'min': 1.0, 'mode': 5.0, 'max': 10.0}) for _ in range(1000)]
    assert all(0 <= v <= 10 for v in samples)  # min=0 due to truncation, max=10


def test_unif(sampler):
    rng = np.random.default_rng(4)
    s = DistributionSampler(rng)
    samples = [s.sample({'type': 'UNIF', 'min': 2.0, 'max': 8.0}) for _ in range(1000)]
    assert all(2.0 <= v <= 8.0 for v in samples)


def test_weib(sampler):
    rng = np.random.default_rng(5)
    s = DistributionSampler(rng)
    samples = [s.sample({'type': 'WEIB', 'scale': 2.0, 'shape': 1.5}) for _ in range(1000)]
    assert all(v >= 0 for v in samples)


def test_erla(sampler):
    rng = np.random.default_rng(6)
    s = DistributionSampler(rng)
    samples = [s.sample({'type': 'ERLA', 'expMean': 2.0, 'kValue': 3}) for _ in range(1000)]
    # Erlang(k=3, mean=2) => mean ~ 6
    assert abs(np.mean(samples) - 6.0) < 0.3


def test_logn(sampler):
    rng = np.random.default_rng(7)
    s = DistributionSampler(rng)
    samples = [s.sample({'type': 'LOGN', 'logMean': 1.0, 'logStdDev': 0.5}) for _ in range(1000)]
    assert all(v >= 0 for v in samples)


def test_beta(sampler):
    rng = np.random.default_rng(8)
    s = DistributionSampler(rng)
    samples = [s.sample({'type': 'BETA', 'alpha': 2.0, 'beta': 5.0}) for _ in range(1000)]
    assert all(0 <= v <= 1 for v in samples)


def test_gamm(sampler):
    rng = np.random.default_rng(9)
    s = DistributionSampler(rng)
    samples = [s.sample({'type': 'GAMM', 'scale': 2.0, 'shape': 3.0}) for _ in range(1000)]
    # Gamma(shape=3, scale=2) => mean ~ 6
    assert abs(np.mean(samples) - 6.0) < 0.3


def test_negative_truncation():
    rng = np.random.default_rng(99)
    s = DistributionSampler(rng)
    # NORM with large negative mean: should truncate to 0
    result = s.sample({'type': 'NORM', 'mean': -100.0, 'stdDev': 1.0})
    assert result == 0.0


def test_expo_invalid_mean():
    rng = np.random.default_rng(10)
    s = DistributionSampler(rng)
    with pytest.raises(ValueError):
        s.sample({'type': 'EXPO', 'mean': -1.0})


def test_time_unit_factor():
    assert time_unit_factor('Minutes', 'Minutes') == 1.0
    assert abs(time_unit_factor('Hours', 'Minutes') - 60.0) < 0.001
    assert abs(time_unit_factor('Seconds', 'Minutes') - 1/60) < 0.0001
    assert abs(time_unit_factor('Days', 'Hours') - 24.0) < 0.001


def test_logn_uses_arena_mean_and_std():
    # Arena LOGN(LogMean, LogStd): parameters are the mean / std of the lognormal itself.
    s = DistributionSampler(np.random.default_rng(11))
    samples = [s.sample({'type': 'LOGN', 'logMean': 4.0, 'logStdDev': 2.0}) for _ in range(20000)]
    assert abs(np.mean(samples) - 4.0) < 0.15
    assert abs(np.std(samples) - 2.0) < 0.2


def test_zero_parameters_are_not_replaced_by_defaults():
    s = DistributionSampler(np.random.default_rng(12))
    assert s.sample({'type': 'Constant', 'value': 0}) == 0
    # TRIA(0, 0, 10): mode 0 must stay 0 (mean 10/3), not silently become 5.
    samples = [s.sample({'type': 'TRIA', 'min': 0, 'mode': 0, 'max': 10}) for _ in range(20000)]
    assert abs(np.mean(samples) - 10 / 3) < 0.1
    assert s.sample({'type': 'NORM', 'mean': 5, 'stdDev': 0}) == 5


def test_time_unit_factor_hours_per_day():
    assert time_unit_factor('Days', 'Hours', hours_per_day=8) == 8

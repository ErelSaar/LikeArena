"""Input Analyzer: distribution fitting (POST /api/fit)."""
import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.engine.replication import run_replications
from app.engine.input_analyzer import FitError, fit_all, parse_values
from app.main import app
from tests.builders import chain, const, create, dispose, model, process, stat

client = TestClient(app)


def best(values):
    return fit_all(list(values))['fits'][0]


def by_name(result, name):
    return next(f for f in result['fits'] if f['distribution'] == name)


def test_exponential_data_with_offset():
    x = 2 + np.random.default_rng(7).exponential(3.0, 2000)
    r = fit_all(list(x))
    expo = by_name(r, 'EXPO')
    assert expo['expression'].startswith('2 + EXPO(')
    assert expo['params']['mean'] == pytest.approx(3.0, rel=0.08)
    assert r['fits'][0]['distribution'] in ('EXPO', 'GAMM', 'WEIB', 'ERLA')
    assert expo['ks']['pValue'] > 0.05


def test_normal_data():
    x = np.random.default_rng(3).normal(50, 5, 3000)
    r = fit_all(list(x))
    norm = by_name(r, 'NORM')
    assert norm['params']['mean'] == pytest.approx(50, abs=0.5)
    assert norm['params']['stdDev'] == pytest.approx(5, rel=0.05)
    assert norm['chiSquare']['pValue'] > 0.01
    # EXPO is a poor fit and ranks below NORM
    assert r['fits'].index(norm) < r['fits'].index(by_name(r, 'EXPO'))


def test_uniform_and_triangular():
    rng = np.random.default_rng(11)
    u = fit_all(list(rng.uniform(5, 15, 2000)))
    assert u['fits'][0]['distribution'] in ('UNIF', 'BETA')
    assert by_name(u, 'UNIF')['params']['min'] == pytest.approx(5, abs=0.05)
    t = fit_all(list(rng.triangular(1, 3, 9, 3000)))
    tri = by_name(t, 'TRIA')
    assert tri['params']['mode'] == pytest.approx(3, abs=1.0)


def test_poisson_for_integer_data():
    x = np.random.default_rng(5).poisson(4, 1000).astype(float)
    r = fit_all(list(x))
    assert r['summary']['integer'] is True
    pois = by_name(r, 'POIS')
    assert r['fits'].index(pois) < 3
    assert pois['params']['mean'] == pytest.approx(4, abs=0.2)
    assert pois['chiSquare']['pValue'] > 0.01
    assert pois['ks'] is None          # KS needs a continuous distribution
    assert r['histogram']['edges'][:2] == [-0.5, 0.5]   # one cell per integer value
    assert 'DISC' in r['empirical']


def test_square_error_ranking_and_histogram():
    x = np.random.default_rng(1).gamma(3, 2, 800)
    r = fit_all(list(x))
    errors = [f['squareError'] for f in r['fits']]
    assert errors == sorted(errors)
    h = r['histogram']
    assert sum(h['counts']) == 800
    assert len(h['edges']) == len(h['counts']) + 1
    assert h['edges'][0] <= min(x) and h['edges'][-1] >= max(x)
    assert len(r['fits'][0]['cellProbabilities']) == len(h['counts'])


def test_every_expression_runs_in_the_engine():
    """Each fitted expression is accepted by the engine as a Process delay and samples sensible values."""
    rng = np.random.default_rng(2)
    for data in (rng.exponential(3, 400), rng.normal(20, 3, 400), rng.poisson(3, 400).astype(float)):
        r = fit_all(list(data))
        # Every expression must compile and run; the best fit and the empirical ones must match the data mean.
        good = {r['fits'][0]['expression']} | set(r['empirical'].values())
        for text in [f['expression'] for f in r['fits']] + list(r['empirical'].values()):
            m = model([create('c', 'Arrive', const(1), max_arrivals=200),
                       process('p', 'Work', {'type': 'Expression', 'expression': text, 'units': 'Minutes'}, action='Delay'),
                       dispose('d', 'Done')], chain('c', 'p', 'd'), length=100000)
            res = run_replications(m)
            mean = stat(res, 'entities', 'Entity 1', 'VATime')
            if text in good:
                assert abs(mean - float(np.mean(data))) < 0.1 * float(np.mean(data)) + 0.2, (text, mean)


def test_errors():
    with pytest.raises(FitError):
        fit_all([1, 2, 3])
    with pytest.raises(FitError, match='equal'):
        fit_all([4.0] * 10)
    with pytest.raises(FitError):
        parse_values('1 2 abc')
    assert parse_values('1, 2;3\n4\t5') == [1, 2, 3, 4, 5]


def test_api():
    res = client.post('/api/fit', json={'text': '1.2 3.4 2.2 5.1 0.7 2.9 4.4 1.8 3.3 2.5'})
    assert res.status_code == 200
    body = res.json()
    assert body['summary']['count'] == 10
    assert body['fits']
    bad = client.post('/api/fit', json={'text': '1 2'})
    assert bad.status_code == 422
    assert 'At least' in bad.json()['detail']['message']

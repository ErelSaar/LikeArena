"""Arena costing: entity holding cost, resource busy / idle / per-use costs."""
import pytest

from app.engine.model import compile_model
from app.engine.replication import run_replications

from tests.builders import chain, const, create, dispose, model, process, resource, stat


def costed(resources, holding=6.0, per_arrival=1, max_arrivals=5, length=60, **kw):
    return model(
        [create('c', 'Arrive', const(10), max_arrivals=max_arrivals, per_arrival=per_arrival),
         process('p', 'Serve', const(4), [('Clerk', 1)]), dispose('d', 'Leave')],
        chain('c', 'p', 'd'), resources=resources, length=length,
        entities=[{'name': 'Entity 1', 'initialPicture': 'Person', 'costPerHour': holding}], **kw)


def clerk(busy=60.0, idle=30.0, use=2.0):
    r = resource('Clerk')
    r.update(costPerBusy=busy, costPerHour=idle, costPerUse=use)
    return r


def test_entity_and_resource_costs():
    res = run_replications(costed([clerk()]))
    # Each entity: 4 minutes of Value Added time, no waiting.
    #   holding 4/60 h * 6 = 0.4, busy 4/60 h * 60 = 4, per use 2  ->  6.4 VA cost
    assert stat(res, 'entities', 'Entity 1', 'VACost') == pytest.approx(6.4)
    assert stat(res, 'entities', 'Entity 1', 'WaitCost') == pytest.approx(0.0)
    assert stat(res, 'entities', 'Entity 1', 'TotalCost') == pytest.approx(6.4)
    # Clerk: busy 20 of 60 minutes.
    assert stat(res, 'resources', 'Clerk', 'BusyCost') == pytest.approx(20.0)
    assert stat(res, 'resources', 'Clerk', 'IdleCost') == pytest.approx(20.0)
    assert stat(res, 'resources', 'Clerk', 'UsageCost') == pytest.approx(10.0)
    assert stat(res, 'resources', 'Clerk', 'TotalCost') == pytest.approx(50.0)
    # System: holding 5 * 0.4 = 2, resources 50.
    assert stat(res, 'system', 'System', 'EntityCost') == pytest.approx(2.0)
    assert stat(res, 'system', 'System', 'ResourceCost') == pytest.approx(50.0)
    assert stat(res, 'system', 'System', 'TotalCost') == pytest.approx(52.0)
    assert stat(res, 'system', 'System', 'VACost') == pytest.approx(32.0)


def test_waiting_cost_is_holding_cost_while_waiting():
    # Two entities arrive together; the second waits 4 minutes at holding cost 6/hour = 0.4.
    res = run_replications(costed([clerk(0, 0, 0)], per_arrival=2, max_arrivals=2))
    assert stat(res, 'entities', 'Entity 1', 'WaitCost') == pytest.approx(0.2)    # average of 0 and 0.4
    assert stat(res, 'entities', 'Entity 1', 'VACost') == pytest.approx(0.4)
    assert stat(res, 'entities', 'Entity 1', 'TotalCost') == pytest.approx(0.6)


def test_cost_rates_are_per_hour_in_any_base_unit():
    m = model([create('c', 'Arrive', const(10, 'Hours'), max_arrivals=1),
               process('p', 'Serve', const(1, 'Hours'), [('Clerk', 1)]), dispose('d', 'Leave')],
              chain('c', 'p', 'd'), resources=[clerk(10, 0, 0)], length=2, unit='Days', base_unit='Hours')
    res = run_replications(m)
    assert stat(res, 'entities', 'Entity 1', 'VACost') == pytest.approx(10.0)   # busy 1 h * 10 per hour; no holding cost
    assert stat(res, 'resources', 'Clerk', 'BusyCost') == pytest.approx(10.0)


def test_infinite_resource_has_no_idle_cost():
    r = clerk(60, 30, 0)
    r['type'] = 'Infinite Capacity'
    res = run_replications(costed([r], holding=0))
    assert stat(res, 'resources', 'Clerk', 'IdleCost') == 0
    assert stat(res, 'resources', 'Clerk', 'BusyCost') == pytest.approx(20.0)


def test_no_cost_statistics_without_cost_rates():
    res = run_replications(costed([resource('Clerk')], holding=0))
    entity = next(r for r in res['results']['summary']['entities'] if r['name'] == 'Entity 1')
    assert 'TotalCost' not in entity['stats']
    system = res['results']['summary']['system'][0]
    assert 'TotalCost' not in system['stats']


def test_warmup_clears_costs():
    # Warm-up of 30 minutes: only entities 4 and 5 are recorded; the clerk is busy 8 of 30 minutes.
    res = run_replications(costed([clerk()], warmup=30))
    assert stat(res, 'entities', 'Entity 1', 'VACost') == pytest.approx(6.4)
    assert stat(res, 'resources', 'Clerk', 'BusyCost') == pytest.approx(8.0)
    assert stat(res, 'system', 'System', 'EntityCost') == pytest.approx(0.8)


def test_negative_cost_is_an_error():
    _, errors, _ = compile_model(costed([clerk(-1)]))
    assert any('Busy / Hour cannot be negative' in e.message for e in errors)
    _, errors, _ = compile_model(costed([clerk()], holding=-2))
    assert any('Holding Cost / Hour cannot be negative' in e.message for e in errors)

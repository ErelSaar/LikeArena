"""
Advanced Process: Hold (Wait for Signal / Scan for Condition), Signal,
Seize / Delay / Release modules, Match and resource failures.
Expected values are worked out by hand in the comments.
"""
import pytest

from app.engine.model import ModelError
from app.engine.replication import run_replications
from tests.builders import chain, const, create, dispose, edge, model, node, process, resource, stat


def seize(id, name, res, qty=1, priority='Medium(2)'):
    return node(id, 'Seize', name=name, priority=priority, resources=[{'resourceName': res, 'quantity': qty}])


def release(id, name, res, qty=1):
    return node(id, 'Release', name=name, resources=[{'resourceName': res, 'quantity': qty}])


def delay(id, name, t, allocation='Value Added'):
    return node(id, 'Delay', name=name, delay=const(t), allocation=allocation)


def with_failures(m, failures):
    m['dataModules']['failures'] = failures
    return m


# --- Hold / Signal -----------------------------------------------------------------------

def signal_model(limit=''):
    # Customers arrive at 0, 1, ..., 9 and wait for signal 1; one signal is sent at t = 5.5.
    nodes = [create('c', 'Customers', const(1), max_arrivals=10),
             node('h', 'Hold', name='Wait Bus', type='Wait for Signal', waitForValue='1', limit=''),
             dispose('d', 'Board'),
             create('b', 'Bus', const(100), max_arrivals=1, first=5.5, entity_type='Bus'),
             node('s', 'Signal', name='Bus Arrives', signalValue='1', limit=limit),
             dispose('d2', 'Bus Leaves')]
    return model(nodes, chain('c', 'h', 'd') + chain('b', 's', 'd2'), length=100,
                 entities=[{'name': 'Entity 1'}, {'name': 'Bus'}])


def test_signal_releases_all_waiting_entities():
    r = run_replications(signal_model())
    assert stat(r, 'entities', 'Entity 1', 'NumberOut') == 6               # arrived at 0..5
    assert stat(r, 'queues', 'Wait Bus.Queue', 'WaitingTime') == pytest.approx(3.0)   # 5.5, 4.5, ..., 0.5
    assert stat(r, 'entities', 'Entity 1', 'WIP') > 0                        # 6..9 are still waiting


def test_signal_limit():
    r = run_replications(signal_model(limit='2'))
    assert stat(r, 'entities', 'Entity 1', 'NumberOut') == 2
    assert stat(r, 'queues', 'Wait Bus.Queue', 'WaitingTime') == pytest.approx((5.5 + 4.5) / 2)


def test_scan_for_condition_waits_until_machine_is_idle():
    # Arrivals at 0..4; a Scan Hold lets an entity through only when NR(M) == 0, then Seize/Delay 3/Release.
    # Service: 0-3, 3-6, 6-9, 9-12, 12-15 -> times in system 3, 5, 7, 9, 11 (average 7);
    # Hold waits 2, 4, 6, 8 (the first entity passes without queueing).
    nodes = [create('c', 'C', const(1), max_arrivals=5),
             node('h', 'Hold', name='Gate', type='Scan for Condition', condition='NR(M) == 0'),
             seize('sz', 'Take M', 'M'), delay('dl', 'Work', 3), release('rl', 'Free M', 'M'), dispose('d', 'D')]
    r = run_replications(model(nodes, chain('c', 'h', 'sz', 'dl', 'rl', 'd'), resources=[resource('M')], length=100))
    assert stat(r, 'entities', 'Entity 1', 'TotalTime') == pytest.approx(7)
    assert stat(r, 'queues', 'Gate.Queue', 'WaitingTime') == pytest.approx(5)
    assert stat(r, 'queues', 'Take M.Queue', 'WaitingTime') == pytest.approx(0)


# --- Seize / Delay / Release ---------------------------------------------------------

def test_seize_delay_release_modules_match_process():
    # Arrivals every 2, service 3, one server: entity k waits (k-1) minutes; 10 entities -> 4.5.
    nodes = [create('c', 'C', const(2), max_arrivals=10), seize('sz', 'Take', 'R'), delay('dl', 'Serve', 3),
             release('rl', 'Give', 'R'), dispose('d', 'D')]
    r = run_replications(model(nodes, chain('c', 'sz', 'dl', 'rl', 'd'), resources=[resource('R')], length=100))
    assert stat(r, 'queues', 'Take.Queue', 'WaitingTime') == pytest.approx(4.5)
    assert stat(r, 'entities', 'Entity 1', 'VATime') == pytest.approx(3)
    assert stat(r, 'resources', 'R', 'TotalNumberSeized') == 10
    p = model([create('c', 'C', const(2), max_arrivals=10), process('p', 'P', const(3), [('R', 1)]), dispose('d', 'D')],
              chain('c', 'p', 'd'), resources=[resource('R')], length=100)
    assert stat(run_replications(p), 'queues', 'P.Queue', 'WaitingTime') == pytest.approx(4.5)


# --- Match ---------------------------------------------------------------------------------

def test_match_any_entities():
    # Parts A at 0,1,2,3,4 and B at 0,2,4,6,8 are matched in pairs at 0,2,4,6,8: A waits 0,1,2,3,4.
    nodes = [create('ca', 'A', const(1), max_arrivals=5, entity_type='A'),
             create('cb', 'B', const(2), max_arrivals=5, entity_type='B'),
             node('m', 'Match', name='Pair', numberToMatch=2, matchType='Any Entities'),
             dispose('da', 'A Out'), dispose('db', 'B Out')]
    edges = [{'id': 'e1', 'source': 'ca', 'target': 'm', 'sourceHandle': 'out', 'targetHandle': 'in1'},
             {'id': 'e2', 'source': 'cb', 'target': 'm', 'sourceHandle': 'out', 'targetHandle': 'in2'},
             edge('m', 'da', 'out1'), edge('m', 'db', 'out2')]
    r = run_replications(model(nodes, edges, length=100, entities=[{'name': 'A'}, {'name': 'B'}]))
    assert stat(r, 'entities', 'A', 'NumberOut') == 5
    assert stat(r, 'queues', 'Pair.Queue1', 'WaitingTime') == pytest.approx(2)
    assert stat(r, 'entities', 'B', 'TotalTime') == pytest.approx(0)


def test_match_based_on_attribute():
    # A parts carry tag 1; B parts (at t = 0..3) carry tag TNOW mod 2 = 0,1,0,1 -> only two find a partner.
    nodes = [create('ca', 'A', const(1), max_arrivals=4, entity_type='A'),
             node('ta', 'Assign', name='Tag A', assignments=[{'type': 'Attribute', 'attributeName': 'tag', 'value': '1'}]),
             create('cb', 'B', const(1), max_arrivals=4, entity_type='B'),
             node('tb', 'Assign', name='Tag B', assignments=[{'type': 'Attribute', 'attributeName': 'tag', 'value': 'MOD(TNOW, 2)'}]),
             node('m', 'Match', name='Pair', numberToMatch=2, matchType='Based on Attribute', attributeName='tag'),
             dispose('da', 'A Out'), dispose('db', 'B Out')]
    edges = chain('ca', 'ta') + chain('cb', 'tb') + [
        {'id': 'e1', 'source': 'ta', 'target': 'm', 'sourceHandle': 'out', 'targetHandle': 'in1'},
        {'id': 'e2', 'source': 'tb', 'target': 'm', 'sourceHandle': 'out', 'targetHandle': 'in2'},
        edge('m', 'da', 'out1'), edge('m', 'db', 'out2')]
    r = run_replications(model(nodes, edges, length=100, entities=[{'name': 'A'}, {'name': 'B'}]))
    assert stat(r, 'entities', 'B', 'NumberOut') == 2
    assert stat(r, 'entities', 'A', 'NumberOut') == 2


# --- Failures ------------------------------------------------------------------------------

def failure_model(rule, kind='Time', **f):
    # Entities at 9 and 13 need the machine for 3 minutes.
    nodes = [create('c', 'C', const(4), max_arrivals=2, first=9), process('p', 'Machining', const(3), [('M', 1)]), dispose('d', 'D')]
    m = model(nodes, chain('c', 'p', 'd'), length=200)
    m['dataModules']['resources'] = [{**resource('M'), 'failures': [{'failureName': 'Breakdown', 'rule': rule}]}]
    return with_failures(m, [{'name': 'Breakdown', 'type': kind, 'upTimeUnits': 'Minutes', 'downTimeUnits': 'Minutes', **f}])


def test_time_failure_ignore_vs_wait():
    # Up 10, down 5. Ignore: the machine fails at 10 while serving (9-12); the 2nd entity (13) waits to 15 -> 5 min.
    # Wait: the failure waits for the job to end at 12, repairs until 17 -> the 2nd entity takes 17 + 3 - 13 = 7.
    ignore = run_replications(failure_model('Ignore', upTime='10', downTime='5'))
    wait = run_replications(failure_model('Wait', upTime='10', downTime='5'))
    totals_ignore = (3 + 5) / 2
    totals_wait = (3 + 7) / 2
    assert stat(ignore, 'entities', 'Entity 1', 'TotalTime') == pytest.approx(totals_ignore)
    assert stat(wait, 'entities', 'Entity 1', 'TotalTime') == pytest.approx(totals_wait)


def test_failed_fraction_over_time():
    m = failure_model('Ignore', upTime='10', downTime='5')
    m['runSetup']['replicationLength'] = 1500   # exactly 100 cycles of 15 minutes
    r = run_replications(m)
    assert stat(r, 'resources', 'M', 'FractionFailed') == pytest.approx(1 / 3)


def test_count_failure():
    # Count 3, down 4, rule Wait, service 0.9, arrivals 0..5: jobs 1-3 take 0.9; the 3rd release (2.9)
    # starts a repair until 6.9; jobs 4-6 then run 6.9-7.8, 7.8-8.7, 8.7-9.6 -> times 4.8, 4.7, 4.6.
    nodes = [create('c', 'C', const(1), max_arrivals=6), process('p', 'Pack', const(0.9), [('M', 1)]), dispose('d', 'D')]
    m = model(nodes, chain('c', 'p', 'd'), length=100)
    m['dataModules']['resources'] = [{**resource('M'), 'failures': [{'failureName': 'Wear', 'rule': 'Wait'}]}]
    with_failures(m, [{'name': 'Wear', 'type': 'Count', 'count': '3', 'downTime': '4', 'downTimeUnits': 'Minutes'}])
    r = run_replications(m)
    assert stat(r, 'entities', 'Entity 1', 'TotalTime') == pytest.approx((3 * 0.9 + 4.8 + 4.7 + 4.6) / 6)


# --- Check Model ---------------------------------------------------------------------------

def test_validation_of_advanced_process():
    nodes = [create('c', 'C', const(1)), node('h', 'Hold', name='H', type='Infinite Hold'),
             node('m', 'Match', name='M', numberToMatch=2), dispose('d', 'D')]
    edges = [edge('c', 'h'), edge('h', 'm')]   # no entry point chosen on the Match
    m = model(nodes, edges)
    m['dataModules']['resources'] = [{**resource('R'), 'failures': [{'failureName': 'Ghost', 'rule': 'Preempt'}]}]
    with pytest.raises(ModelError) as e:
        run_replications(m)
    text = ' | '.join(i.message for i in e.value.issues)
    assert "Hold type 'Infinite Hold' is not supported" in text
    assert 'without choosing one of its 2 entry points' in text
    assert "failure 'Ghost' does not exist" in text
    assert "'M': exit 1 is not connected" in text

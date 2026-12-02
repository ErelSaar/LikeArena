"""
Engine tests: analytical validation (M/M/1, M/M/c) and Arena module semantics.
"""
import math

import pytest

from app.engine.engine import SimulationError, SimulationLimitError
from app.engine.model import ModelError
from app.engine.replication import run_replications

from tests.builders import (
    chain, const, create, dispose, edge, expo, mm1, model, node, process, resource, stat,
)


def erlang_c_wq(lam: float, mu: float, c: int) -> float:
    a = lam / mu
    rho = a / c
    s = sum(a ** k / math.factorial(k) for k in range(c))
    p_wait = (a ** c / math.factorial(c)) / ((1 - rho) * s + a ** c / math.factorial(c))
    return p_wait / (c * mu - lam)


# --- Analytical validation ------------------------------------------------------

def test_mm1_matches_theory():
    lam, mu = 0.8, 1.0
    r = run_replications(mm1(lam, mu, length=40000, reps=5, warmup=2000))
    rho = lam / mu
    assert stat(r, 'resources', 'Server', 'ScheduledUtilization') == pytest.approx(rho, abs=0.03)
    assert stat(r, 'queues', 'Serve.Queue', 'WaitingTime') == pytest.approx(rho / (mu - lam), rel=0.15)   # Wq = 4
    assert stat(r, 'queues', 'Serve.Queue', 'NumberWaiting') == pytest.approx(rho ** 2 / (1 - rho), rel=0.15)  # Lq = 3.2
    assert stat(r, 'entities', 'Entity 1', 'WIP') == pytest.approx(rho / (1 - rho), rel=0.15)  # L = 4
    assert stat(r, 'entities', 'Entity 1', 'TotalTime') == pytest.approx(1 / (mu - lam), rel=0.15)  # W = 5
    hw = stat(r, 'queues', 'Serve.Queue', 'WaitingTime', 'halfWidth')
    assert hw is not None and hw > 0


def test_mmc_matches_erlang_c():
    lam, mu, c = 1.6, 1.0, 2
    r = run_replications(mm1(lam, mu, servers=c, length=40000, reps=4, warmup=2000))
    assert stat(r, 'queues', 'Serve.Queue', 'WaitingTime') == pytest.approx(erlang_c_wq(lam, mu, c), rel=0.15)
    assert stat(r, 'resources', 'Server', 'NumberBusy') == pytest.approx(lam / mu, rel=0.05)
    assert stat(r, 'resources', 'Server', 'ScheduledUtilization') == pytest.approx(lam / (c * mu), abs=0.03)


def test_little_law_holds():
    r = run_replications(mm1(0.5, 1.0, length=30000, reps=2))
    lam_eff = stat(r, 'entities', 'Entity 1', 'NumberOut') / (30000 - 1000)
    assert stat(r, 'entities', 'Entity 1', 'WIP') == pytest.approx(lam_eff * stat(r, 'entities', 'Entity 1', 'TotalTime'), rel=0.05)


# --- Reproducibility --------------------------------------------------------------

def test_same_seed_same_results_different_seed_differs():
    a = run_replications(mm1(0.7, 1.0, length=3000, reps=3, seed=7))
    b = run_replications(mm1(0.7, 1.0, length=3000, reps=3, seed=7))
    c = run_replications(mm1(0.7, 1.0, length=3000, reps=3, seed=8))
    assert a['results']['summary'] == b['results']['summary']
    assert a['results']['summary'] != c['results']['summary']
    per = [rep['entities']['Entity 1']['NumberOut'] for rep in a['results']['perReplication']]
    assert len(set(per)) > 1, 'replications must use different random streams'
    assert a['results']['seed'] == 7


# --- Process / resources ---------------------------------------------------------

def test_resource_quantity_is_respected():
    # Two entities arrive together, each needs 2 of 3 units -> the second waits for the first.
    m = model([create('c', 'C', const(10), per_arrival=2, max_arrivals=2),
               process('p', 'P', const(1), [('R', 2)]), dispose('d', 'D')],
              chain('c', 'p', 'd'), resources=[resource('R', 3)], length=100)
    r = run_replications(m)
    assert stat(r, 'queues', 'P.Queue', 'WaitingTime') == pytest.approx(0.5)
    assert stat(r, 'resources', 'R', 'NumberBusy') == pytest.approx(4 / 100)


def test_quantity_above_capacity_is_an_error():
    m = model([create('c', 'C', const(1), max_arrivals=1), process('p', 'P', const(1), [('R', 2)]), dispose('d', 'D')],
              chain('c', 'p', 'd'), resources=[resource('R', 1)])
    with pytest.raises(SimulationError) as e:
        run_replications(m)
    assert e.value.module_id == 'p'


def test_seize_delay_then_delay_release_holds_resource_across_modules():
    m = model([create('c', 'C', const(10), max_arrivals=50),
               process('p1', 'Start', const(2), [('R', 1)], action='Seize Delay'),
               process('p2', 'Finish', const(3), [('R', 1)], action='Delay Release'),
               dispose('d', 'D')],
              chain('c', 'p1', 'p2', 'd'), resources=[resource('R', 1)], length=500)
    r = run_replications(m)
    assert stat(r, 'resources', 'R', 'NumberBusy') == pytest.approx(0.5)
    assert stat(r, 'entities', 'Entity 1', 'NumberOut') == 50
    assert stat(r, 'processes', 'Finish', 'VATimePerEntity') == pytest.approx(3)


def test_release_without_seize_is_reported_with_module():
    m = model([create('c', 'C', const(1), max_arrivals=1),
               process('p', 'Oops', const(1), [('R', 1)], action='Delay Release'), dispose('d', 'D')],
              chain('c', 'p', 'd'), resources=[resource('R', 1)])
    with pytest.raises(SimulationError) as e:
        run_replications(m)
    assert e.value.module_id == 'p'
    assert 'holds 0' in str(e.value)


def test_dispose_while_holding_resource_is_an_error():
    m = model([create('c', 'C', const(1), max_arrivals=1),
               process('p', 'P', const(1), [('R', 1)], action='Seize Delay'), dispose('d', 'D')],
              chain('c', 'p', 'd'), resources=[resource('R', 1)])
    with pytest.raises(SimulationError) as e:
        run_replications(m)
    assert e.value.module_id == 'd'


def test_priority_serves_high_before_low():
    m = model([create('c1', 'C1', expo(1.6)), create('c2', 'C2', expo(1.6)),
               process('hi', 'Urgent', expo(0.7), [('R', 1)], priority='High(1)'),
               process('lo', 'Routine', expo(0.7), [('R', 1)], priority='Low(3)'),
               dispose('d1', 'D1'), dispose('d2', 'D2')],
              chain('c1', 'hi', 'd1') + chain('c2', 'lo', 'd2'), resources=[resource('R', 1)], length=20000)
    r = run_replications(m)
    assert stat(r, 'queues', 'Urgent.Queue', 'WaitingTime') * 3 < stat(r, 'queues', 'Routine.Queue', 'WaitingTime')


def test_lifo_queue_has_longer_maximum_wait_than_fifo():
    fifo = run_replications(mm1(0.85, 1.0, length=20000, seed=3))
    lifo = run_replications(mm1(0.85, 1.0, length=20000, seed=3, queue_type='LIFO'))
    assert stat(lifo, 'queues', 'Serve.Queue', 'MaxWaitingTime') > 1.5 * stat(fifo, 'queues', 'Serve.Queue', 'MaxWaitingTime')


def test_lowest_attribute_value_ranking():
    # Every arrival gets attribute "size" = its serial number mod 2; small jobs go first.
    m = model([create('c', 'C', expo(1.0)),
               node('a', 'Assign', name='Tag', assignments=[{'type': 'Attribute', 'attributeName': 'size', 'value': 'MOD(Entity.SerialNumber, 2)'}]),
               node('dec', 'Decide', name='Split', type='2-Way by Condition', condition='size == 0'),
               node('r0', 'Record', name='Small', type='Time Interval', attribute='arrived', tallyName='Small'),
               node('r1', 'Record', name='Large', type='Time Interval', attribute='arrived', tallyName='Large'),
               process('p', 'Serve', expo(0.9), [('Server', 1)]),
               node('a0', 'Assign', name='Stamp', assignments=[{'type': 'Attribute', 'attributeName': 'arrived', 'value': 'TNOW'}]),
               dispose('d0', 'D0'), dispose('d1', 'D1')],
              chain('c', 'a', 'a0', 'p', 'dec') + [edge('dec', 'r0', 'true'), edge('dec', 'r1', 'false')]
              + chain('r0', 'd0') + chain('r1', 'd1'),
              resources=[resource('Server', 1)], length=20000,
              queues=[{'name': 'Serve.Queue', 'type': 'Lowest Attribute Value', 'attributeName': 'size', 'shared': False}])
    r = run_replications(m)
    assert stat(r, 'tallies', 'Small', 'Average') * 2 < stat(r, 'tallies', 'Large', 'Average')


def test_infinite_capacity_never_waits():
    m = model([create('c', 'C', expo(1)), process('p', 'P', expo(5), [('R', 1)]), dispose('d', 'D')],
              chain('c', 'p', 'd'), resources=[resource('R', type='Infinite Capacity')], length=20000)
    r = run_replications(m)
    assert stat(r, 'queues', 'P.Queue', 'WaitingTime') == 0
    assert stat(r, 'resources', 'R', 'NumberBusy') == pytest.approx(5, rel=0.1)
    assert stat(r, 'resources', 'R', 'ScheduledUtilization') is None


def test_capacity_schedule_blocks_service_when_off():
    sched = [{'name': 'Shift', 'type': 'Capacity', 'timeUnits': 'Minutes',
              'durations': [{'value': 1, 'duration': 60}, {'value': 0, 'duration': 60}]}]
    m = model([create('c', 'C', const(10)), process('p', 'P', const(1), [('R', 1)]), dispose('d', 'D')],
              chain('c', 'p', 'd'), resources=[resource('R', type='Based on Schedule', schedule='Shift')],
              schedules=sched, length=1200)
    r = run_replications(m)
    assert stat(r, 'resources', 'R', 'NumberScheduled') == pytest.approx(0.5)
    # Arrivals at 60, 70, ..., 110 of each off hour wait until the next on hour.
    assert stat(r, 'queues', 'P.Queue', 'MaxWaitingTime') == pytest.approx(60)
    assert stat(r, 'queues', 'P.Queue', 'WaitingTime') > 10


def test_arrival_schedule_rate():
    sched = [{'name': 'Arrivals', 'type': 'Arrival', 'timeUnits': 'Hours',
              'durations': [{'value': 60, 'duration': 1}, {'value': 0, 'duration': 1}]}]
    m = model([create('c', 'C', {'type': 'Schedule', 'scheduleName': 'Arrivals', 'units': 'Minutes'}), dispose('d', 'D')],
              chain('c', 'd'), schedules=sched, length=100, unit='Hours', base_unit='Minutes', reps=5)
    r = run_replications(m)
    # 50 "on" hours at 60/hour = 3000 expected arrivals.
    assert stat(r, 'entities', 'Entity 1', 'NumberIn') == pytest.approx(3000, rel=0.05)


# --- Decide ---------------------------------------------------------------------------

def test_decide_chance_and_condition():
    m = model([create('c', 'C', const(1), max_arrivals=4000),
               node('dec', 'Decide', name='Route', type='2-Way by Chance', percentTrue=30),
               node('rt', 'Record', name='True', type='Count', counterName='T'),
               node('rf', 'Record', name='False', type='Count', counterName='F'),
               dispose('d1', 'D1'), dispose('d2', 'D2')],
              chain('c', 'dec') + [edge('dec', 'rt', 'true'), edge('dec', 'rf', 'false')] + chain('rt', 'd1') + chain('rf', 'd2'),
              length=10000)
    r = run_replications(m)
    assert stat(r, 'counters', 'T', 'Value') == pytest.approx(1200, rel=0.08)
    assert stat(r, 'counters', 'T', 'Value') + stat(r, 'counters', 'F', 'Value') == 4000


def test_n_way_decide_by_chance_and_condition():
    m = model([create('c', 'C', const(1), max_arrivals=3000),
               node('dec', 'Decide', name='Route', type='N-Way by Chance',
                    outputs=[{'label': 'A', 'value': '20'}, {'label': 'B', 'value': '30'}]),
               node('ra', 'Record', name='A', type='Count'), node('rb', 'Record', name='B', type='Count'),
               node('re', 'Record', name='Else', type='Count'), dispose('d', 'D')],
              chain('c', 'dec') + [edge('dec', 'ra', 'cond0'), edge('dec', 'rb', 'cond1'), edge('dec', 're', 'else')]
              + [edge('ra', 'd'), edge('rb', 'd'), edge('re', 'd')], length=10000)
    r = run_replications(m)
    assert stat(r, 'counters', 'A', 'Value') == pytest.approx(600, rel=0.12)
    assert stat(r, 'counters', 'B', 'Value') == pytest.approx(900, rel=0.1)
    assert stat(r, 'counters', 'Else', 'Value') == pytest.approx(1500, rel=0.08)

    m2 = model([create('c', 'C', const(1), max_arrivals=9),
                node('dec', 'Decide', name='Route', type='N-Way by Condition',
                     outputs=[{'label': 'A', 'value': 'Entity.SerialNumber <= 3'}, {'label': 'B', 'value': 'Entity.SerialNumber <= 5'}]),
                node('ra', 'Record', name='A', type='Count'), node('rb', 'Record', name='B', type='Count'),
                node('re', 'Record', name='Else', type='Count'), dispose('d', 'D')],
               chain('c', 'dec') + [edge('dec', 'ra', 'cond0'), edge('dec', 'rb', 'cond1'), edge('dec', 're', 'else')]
               + [edge('ra', 'd'), edge('rb', 'd'), edge('re', 'd')], length=100)
    r2 = run_replications(m2)
    assert [stat(r2, 'counters', n, 'Value') for n in ('A', 'B', 'Else')] == [3, 2, 4]


# --- Batch / Separate ------------------------------------------------------------------

def test_permanent_batch():
    m = model([create('c', 'C', const(1), max_arrivals=30),
               node('b', 'Batch', name='Pack', type='Permanent', batchSize=3, rule='Any Entity', saveCriterion='Last',
                    representativeEntityType='Box'),
               dispose('d', 'D')], chain('c', 'b', 'd'), length=100)
    r = run_replications(m)
    assert stat(r, 'entities', 'Box', 'NumberOut') == 10
    assert stat(r, 'entities', 'Entity 1', 'NumberIn') == 30
    # The 1st and 2nd member of each batch wait 2 and 1 minutes.
    assert stat(r, 'queues', 'Pack.Queue', 'WaitingTime') == pytest.approx(1.0)


def test_temporary_batch_then_split_restores_members():
    m = model([create('c', 'C', const(1), max_arrivals=30),
               node('b', 'Batch', name='Group', type='Temporary', batchSize=3, rule='Any Entity', saveCriterion='Last'),
               process('p', 'Move', const(5), [('Cart', 1)]),
               node('s', 'Separate', name='Unpack', type='Split Existing Batch'),
               dispose('d', 'D')], chain('c', 'b', 'p') + [edge('p', 's'), edge('s', 'd', 'original')],
              resources=[resource('Cart', 1)], length=1000)
    r = run_replications(m)
    assert stat(r, 'entities', 'Entity 1', 'NumberOut') == 30
    assert stat(r, 'resources', 'Cart', 'TotalNumberSeized') == 10


def test_batch_by_attribute_groups_separately():
    m = model([create('c', 'C', const(1), max_arrivals=10),
               node('a', 'Assign', name='Tag', assignments=[{'type': 'Attribute', 'attributeName': 'kind', 'value': 'MOD(Entity.SerialNumber, 2)'}]),
               node('b', 'Batch', name='Pair', type='Permanent', batchSize=2, rule='By Attribute', attributeName='kind',
                    saveCriterion='Sum', representativeEntityType='Pair'),
               node('r', 'Record', name='Kinds', type='Expression', value='kind', tallyName='Kinds'),
               dispose('d', 'D')], chain('c', 'a', 'b', 'r', 'd'), length=100)
    r = run_replications(m)
    assert stat(r, 'entities', 'Pair', 'NumberOut') == 4  # 5 odd + 5 even -> 2 + 2 batches, one of each left waiting
    assert stat(r, 'tallies', 'Kinds', 'Average') == pytest.approx(1.0)  # (0+0+2+2)/4 with Sum criterion


def test_separate_duplicates():
    m = model([create('c', 'C', const(1), max_arrivals=20),
               node('s', 'Separate', name='Copy', type='Duplicate Original', numDuplicates=2),
               dispose('d1', 'Orig'), dispose('d2', 'Dups')],
              chain('c', 's') + [edge('s', 'd1', 'original'), edge('s', 'd2', 'duplicate')], length=100)
    r = run_replications(m)
    assert stat(r, 'entities', 'Entity 1', 'NumberOut') == 60
    assert stat(r, 'entities', 'Entity 1', 'NumberIn') == 60


# --- Assign / Record / Run setup -------------------------------------------------------

def test_record_types():
    m = model([create('c', 'C', const(5), max_arrivals=11),
               node('a', 'Assign', name='Stamp', assignments=[{'type': 'Attribute', 'attributeName': 'start', 'value': 'TNOW'}]),
               node('rb', 'Record', name='Gap', type='Time Between', tallyName='Gap'),
               process('p', 'Work', const(3), action='Delay'),
               node('ri', 'Record', name='Cycle', type='Time Interval', attribute='start', tallyName='Cycle'),
               node('rc', 'Record', name='Count2', type='Count', counterName='Doubled', value='2'),
               node('re', 'Record', name='Expr', type='Expression', value='start / 5', tallyName='Index'),
               dispose('d', 'D')], chain('c', 'a', 'rb', 'p', 'ri', 'rc', 're', 'd'), length=1000)
    r = run_replications(m)
    assert stat(r, 'tallies', 'Gap', 'Average') == pytest.approx(5)
    assert r['results']['summary']['tallies'][0]['stats']['Observations']['average'] == 10
    assert stat(r, 'tallies', 'Cycle', 'Average') == pytest.approx(3)
    assert stat(r, 'counters', 'Doubled', 'Value') == 22
    assert stat(r, 'tallies', 'Index', 'Average') == pytest.approx(5)


def test_variables_arrays_and_terminating_condition():
    m = model([create('c', 'C', const(1)),
               node('a', 'Assign', name='Count', assignments=[
                   {'type': 'Variable', 'variableName': 'Total', 'value': 'Total + 1'},
                   {'type': 'Other', 'attributeName': 'Bins(2)', 'value': 'Bins(2) + 10'}]),
               node('r', 'Record', name='Rec', type='Expression', value='Bins(2)', tallyName='Bins'),
               dispose('d', 'D')], chain('c', 'a', 'r', 'd'),
              variables=[{'name': 'Total', 'initialValue': 0}, {'name': 'Bins', 'initialValue': 0, 'rows': 3}],
              length=1000, terminate='Total >= 25')
    r = run_replications(m)
    assert r['results']['endTimes'] == [24]
    assert stat(r, 'entities', 'Entity 1', 'NumberOut') == 25
    assert stat(r, 'tallies', 'Bins', 'Average') == pytest.approx(10 * 13)


def test_assign_entity_type_moves_statistics():
    m = model([create('c', 'C', const(1), max_arrivals=5),
               node('a', 'Assign', name='Relabel', assignments=[{'type': 'Entity Type', 'value': 'Part'}]),
               dispose('d', 'D')], chain('c', 'a', 'd'), length=100)
    r = run_replications(m)
    assert stat(r, 'entities', 'Part', 'NumberOut') == 5
    assert stat(r, 'entities', 'Entity 1', 'NumberIn') == 5


def test_warmup_clears_statistics():
    m = model([create('c', 'C', const(1)), dispose('d', 'D')], chain('c', 'd'), length=100, warmup=40)
    r = run_replications(m)
    assert stat(r, 'entities', 'Entity 1', 'NumberIn') == pytest.approx(60, abs=1)


def test_time_units_are_converted_to_base_units():
    # Base unit Hours, delay given in Minutes, replication length 10 hours.
    m = model([create('c', 'C', const(1, 'Hours'), max_arrivals=5), process('p', 'P', const(30, 'Minutes'), action='Delay'),
               dispose('d', 'D')], chain('c', 'p', 'd'), length=10, unit='Hours', base_unit='Hours')
    r = run_replications(m)
    assert r['results']['baseTimeUnit'] == 'Hours'
    assert stat(r, 'entities', 'Entity 1', 'TotalTime') == pytest.approx(0.5)
    # A day lasts "Hours per Day" hours: with 8, one Day between arrivals = 480 minutes.
    days = model([create('c', 'C', const(1, 'Days'), max_arrivals=3), dispose('d', 'D')], chain('c', 'd'),
                 length=100, unit='Hours', base_unit='Minutes', hours_per_day=8)
    rd = run_replications(days)
    creates = [ev['time'] for ev in rd['events'] if ev['action'] == 'create']
    assert creates == [0, 480, 960]


def test_run_limit_stops_long_runs():
    with pytest.raises(SimulationLimitError):
        run_replications(mm1(0.5, 1.0, length=1e7), max_steps=10_000)


# --- Validation (Check Model) ------------------------------------------------------------

def _errors(m):
    with pytest.raises(ModelError) as e:
        run_replications(m)
    return e.value.issues


def test_validation_reports_problems_with_module_ids():
    m = model([create('c', 'C', expo(1)), process('p', 'P', expo(1), [('Ghost', 1)]),
               node('dec', 'Decide', name='D', type='2-Way by Condition', condition='missing > 1'),
               dispose('d', 'P')],  # duplicate name
              chain('c', 'p', 'dec') + [edge('dec', 'd', 'true')])
    issues = _errors(m)
    text = ' | '.join(i.message for i in issues)
    assert "resource 'Ghost' does not exist" in text
    assert "Unknown name 'missing'" in text
    assert 'False exit is not connected' in text
    assert "Module name 'P' is used by more than one module" in text
    assert {i.moduleId for i in issues} >= {'p', 'dec', 'd'}


def test_validation_rejects_two_connections_from_one_exit():
    m = model([create('c', 'C', expo(1)), dispose('d1', 'D1'), dispose('d2', 'D2')], [edge('c', 'd1'), edge('c', 'd2')])
    assert any('more than one connection' in i.message for i in _errors(m))


def test_validation_requires_create_and_run_setup_values():
    m = model([dispose('d', 'D')], [], length=-5)
    text = ' | '.join(i.message for i in _errors(m))
    assert 'at least one Create' in text
    assert 'Replication length must be > 0' in text


def test_n_way_exits_must_be_connected():
    m = model([create('c', 'C', expo(1)),
               node('dec', 'Decide', name='Route', type='N-Way by Chance', outputs=[{'label': 'A', 'value': '50'}]),
               dispose('d', 'D')], chain('c', 'dec') + [edge('dec', 'd', 'cond0')])
    assert any('Else exit is not connected' in i.message for i in _errors(m))


def test_injection_attempts_are_rejected_safely():
    for expr in ['__import__("os").system("echo hi")', "().__class__.__bases__", 'open("x")', 'exec("1")']:
        m = model([create('c', 'C', const(1), max_arrivals=1),
                   node('a', 'Assign', name='A', assignments=[{'type': 'Attribute', 'attributeName': 'x', 'value': expr}]),
                   dispose('d', 'D')], chain('c', 'a', 'd'))
        issues = _errors(m)
        assert issues and issues[0].moduleId == 'a'


def test_infinite_replication_runs_until_all_entities_leave():
    m = model([create('c', 'C', expo(1), max_arrivals=100), process('p', 'P', expo(0.8), [('R', 1)]), dispose('d', 'D')],
              chain('c', 'p', 'd'), resources=[resource('R')], length=0)
    r = run_replications(m)
    assert stat(r, 'entities', 'Entity 1', 'NumberOut') == 100
    assert r['results']['replicationLength'] is None
    assert r['results']['endTimes'][0] > 50
    assert any('Infinite' in w['message'] for w in r['warnings'])


def test_variable_statistics_and_frequencies():
    # Inventory: +7 every 8 hours, a customer takes one per hour if available.
    m = model([create('s', 'Supply', const(8, 'Hours')), create('k', 'Customer', expo(1, 'Hours'), entity_type='Customer'),
               node('as', 'Assign', name='Restock', assignments=[{'type': 'Variable', 'variableName': 'Inventory', 'value': 'Inventory + 7'}]),
               node('dec', 'Decide', name='InStock', type='2-Way by Condition', condition='Inventory > 0'),
               node('ab', 'Assign', name='Buy', assignments=[{'type': 'Variable', 'variableName': 'Inventory', 'value': 'Inventory - 1'}]),
               node('lost', 'Record', name='Lost', type='Count'),
               dispose('d1', 'D1'), dispose('d2', 'D2'), dispose('d3', 'D3')],
              chain('s', 'as', 'd1') + chain('k', 'dec') + [edge('dec', 'ab', 'true'), edge('dec', 'lost', 'false')]
              + chain('ab', 'd2') + chain('lost', 'd3'),
              variables=[{'name': 'Inventory', 'initialValue': 0, 'reportStatistics': True}],
              length=20 * 24, unit='Hours', reps=3)
    r = run_replications(m)
    avg = stat(r, 'variables', 'Inventory', 'Average')
    assert 0 < avg < 7
    assert stat(r, 'variables', 'Inventory', 'Minimum') == 0
    assert stat(r, 'variables', 'Inventory', 'Maximum') >= 7
    freq = r['results']['histograms']['variables']['Inventory']['bins']
    assert sum(b['percent'] for b in freq) == pytest.approx(100)
    assert stat(r, 'counters', 'Lost', 'Value') > 0


def test_array_initial_values_per_element():
    m = model([create('c', 'C', const(1), max_arrivals=3),
               node('a', 'Assign', name='Pick', assignments=[{'type': 'Attribute', 'attributeName': 'v', 'value': 'Board(Entity.SerialNumber)'}]),
               node('r', 'Record', name='R', type='Expression', value='v', tallyName='Vals'),
               dispose('d', 'D')], chain('c', 'a', 'r', 'd'),
              variables=[{'name': 'Board', 'rows': 3, 'initialValue': '5, 10, 30'}], length=100)
    r = run_replications(m)
    assert stat(r, 'tallies', 'Vals', 'Average') == pytest.approx(15)
    assert stat(r, 'tallies', 'Vals', 'Maximum') == 30


def test_tally_histogram():
    m = model([create('c', 'C', expo(1), max_arrivals=500),
               node('r', 'Record', name='R', type='Expression', value='UNIF(0, 10)', tallyName='U'), dispose('d', 'D')],
              chain('c', 'r', 'd'), length=0)
    r = run_replications(m)
    h = r['results']['histograms']['tallies']['U']
    assert h['observations'] == 500
    assert len(h['bins']) == 20
    assert sum(b['count'] for b in h['bins']) == 500


def test_events_carry_what_the_animation_needs():
    m = model([create('c', 'C', const(10), max_arrivals=2), process('p', 'P', const(3), [('R', 1)]), dispose('d', 'D')],
              chain('c', 'p', 'd'), resources=[resource('R')], length=100)
    events = run_replications(m)['events']
    first = [ev for ev in events if ev['entityId'] == 'e1']
    assert [ev['action'] for ev in first] == ['create', 'enter', 'queue', 'seize', 'delay', 'release', 'dispose']
    assert first[0]['data'] == {'type': 'Entity 1', 'picture': 'Person'}
    assert first[3]['data'] == {'resources': [['R', 1]]}
    assert first[4]['data'] == {'duration': 3}
    times = [ev['time'] for ev in events]
    assert times == sorted(times)


def test_capacity_and_failure_events_are_logged():
    sched = [{'name': 'S', 'type': 'Capacity', 'timeUnits': 'Minutes', 'durations': [{'value': 2, 'duration': 30}, {'value': 0, 'duration': 30}]}]
    m = model([create('c', 'C', const(100), max_arrivals=1), dispose('d', 'D')], chain('c', 'd'),
              resources=[resource('R', type='Based on Schedule', schedule='S')], schedules=sched, length=100)
    caps = [(ev['time'], ev['data']['capacity']) for ev in run_replications(m)['events'] if ev['action'] == 'capacity']
    assert caps == [(0, 2), (30, 0), (60, 2), (90, 0)]


def test_animation_objects_are_ignored_by_the_simulation_and_watch_expressions():
    m = model([create('c', 'C', const(1), max_arrivals=3), process('p', 'P', const(5), [('R', 1)]), dispose('d', 'D'),
               node('clk', 'Clock', name='Clock 1', startTime='06:00'),
               node('box', 'Box', name='Box 1', width=100, height=50),
               node('v', 'Variable', name='Waiting', expression='NQ(P.Queue)'),
               node('pl', 'Plot', name='Plot 1', series=[{'expression': 'NR(R)', 'color': '#f00'}])],
              chain('c', 'p', 'd'), resources=[resource('R')], length=100)
    r = run_replications(m)
    watched = [(ev['time'], ev['data']['key'], ev['data']['v']) for ev in r['events'] if ev['action'] == 'watch']
    queue = [(t, v) for t, k, v in watched if k == 'v:0']
    busy = [(t, v) for t, k, v in watched if k == 'pl:0']
    assert queue == [(0, 0), (1, 1), (2, 2), (5, 1), (10, 0)]
    assert busy == [(0, 0), (0, 1), (15, 0)]   # idle at the start, busy from the first arrival until the third finishes


def test_watch_expressions_are_checked():
    m = model([create('c', 'C', const(1), max_arrivals=1), dispose('d', 'D'),
               node('v', 'Variable', name='Bad', expression='NQ(Nowhere)')], chain('c', 'd'))
    with pytest.raises(ModelError) as e:
        run_replications(m)
    assert e.value.issues[0].moduleId == 'v'


def test_entity_pictures_are_sent_to_the_animation():
    """Create logs the entity type's Initial Picture; Assign Picture logs the new picture once."""
    from app.engine.model import compile_model
    m = model([create('c', 'Arrive', const(1), max_arrivals=2),
               node('a', 'Assign', name='Paint', assignments=[{'type': 'Picture', 'value': 'picture.red ball'}]),
               node('a2', 'Assign', name='Again', assignments=[{'type': 'Picture', 'value': 'Red Ball'}]),
               dispose('d', 'Leave')],
              chain('c', 'a', 'a2', 'd'), length=10,
              entities=[{'name': 'Entity 1', 'initialPicture': 'Report'}])
    res = run_replications(m)
    ev = [e for e in res['events'] if e['entityId'] == 'e1']
    pics = [(e['action'], (e.get('data') or {}).get('picture')) for e in ev]
    assert pics[0] == ('create', 'Report')
    assert ('assign', 'Red Ball') in pics
    assert [p for _, p in pics if p] == ['Report', 'Red Ball']    # sent only when it changes
    m['nodes'][1]['config']['assignments'][0]['value'] = 'Unicorn'
    _, errors, warnings = compile_model(m)
    assert not errors and any("picture 'Unicorn'" in w.message for w in warnings)

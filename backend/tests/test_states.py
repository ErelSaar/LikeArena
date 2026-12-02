"""
Resource states (Arena StateSet and the Frequencies report): share of time, number of
occurrences and average time in each state. Expected values are worked out by hand.
"""
import pytest

from app.engine.model import ModelError
from app.engine.replication import run_replications
from tests.builders import chain, const, create, dispose, model, node, process, resource, stat
from tests.test_advanced_process import failure_model


def freq(r, name, key='Percent'):
    return stat(r, 'frequencies', name, key)


def test_automatic_states_without_a_stateset():
    # Arrivals at 0, 10, ..., 90, service 4: busy 40 of 100 minutes in 10 periods, idle 6 minutes 10 times
    # (the idle moment at time 0 lasts no time and is not an occurrence).
    nodes = [create('c', 'C', const(10)), process('p', 'Work', const(4), [('M', 1)]), dispose('d', 'D')]
    r = run_replications(model(nodes, chain('c', 'p', 'd'), resources=[resource('M')], length=100))
    assert freq(r, 'M: Busy') == pytest.approx(40)
    assert freq(r, 'M: Idle') == pytest.approx(60)
    assert freq(r, 'M: Busy', 'Occurrences') == 10
    assert freq(r, 'M: Idle', 'Occurrences') == 10
    assert freq(r, 'M: Idle', 'AverageTime') == pytest.approx(6)
    assert [row['name'] for row in r['results']['summary']['frequencies']] == ['M: Idle', 'M: Busy']


def test_stateset_names_the_scheduled_break():
    # Capacity 1 for 50 minutes, then 0 for 10 (a smoking break), no work: 2 cycles in 120 minutes.
    sched = [{'name': 'Shift', 'type': 'Capacity', 'timeUnits': 'Minutes',
              'durations': [{'value': 1, 'duration': 50}, {'value': 0, 'duration': 10}]}]
    nodes = [create('c', 'C', const(10), first=1000), process('p', 'Work', const(4), [('Machine', 1)]), dispose('d', 'D')]
    m = model(nodes, chain('c', 'p', 'd'), schedules=sched, length=120,
              resources=[{**resource('Machine', type='Based on Schedule', schedule='Shift'), 'stateSet': 'Machine States'}])
    m['dataModules']['stateSets'] = [{'name': 'Machine States', 'states': [
        {'state': 'Working', 'autoState': 'Busy'}, {'state': 'Waiting', 'autoState': 'Idle'},
        {'state': 'Smoking Break', 'autoState': 'Inactive'}]}]
    r = run_replications(m)
    assert freq(r, 'Machine: Waiting') == pytest.approx(100 * 100 / 120)
    assert freq(r, 'Machine: Smoking Break') == pytest.approx(100 * 20 / 120)
    assert freq(r, 'Machine: Smoking Break', 'Occurrences') == 2
    assert freq(r, 'Machine: Waiting', 'Occurrences') == 2
    assert freq(r, 'Machine: Working') == 0
    assert freq(r, 'Machine: Working', 'AverageTime') is None
    # the animation is told the state names
    states = [(e['time'], e['data']['state'], e['data']['kind']) for e in r['events'] if e['action'] == 'state']
    # (at time 0 the capacity is 0 until the schedule sets it, at the same time)
    assert states == [(0, 'Smoking Break', 'inactive'), (0, 'Waiting', 'idle'), (50, 'Smoking Break', 'inactive'),
                      (60, 'Waiting', 'idle'), (110, 'Smoking Break', 'inactive'), (120, 'Waiting', 'idle')]


def test_a_failure_has_its_own_state():
    # Up 10, down 5 for 1500 minutes: 100 breakdowns of 5 minutes = 1/3 of the time.
    m = failure_model('Ignore', upTime='10', downTime='5')
    m['runSetup']['replicationLength'] = 1500
    m['dataModules']['resources'][0]['stateSet'] = 'MS'
    m['dataModules']['stateSets'] = [{'name': 'MS', 'states': [
        {'state': 'Running', 'autoState': 'Busy'}, {'state': 'Waiting', 'autoState': 'Idle'},
        {'state': 'Jammed', 'autoState': 'Breakdown'}]}]
    r = run_replications(m)
    assert freq(r, 'M: Jammed') == pytest.approx(100 / 3)
    assert freq(r, 'M: Jammed', 'Occurrences') == 100
    assert freq(r, 'M: Jammed', 'AverageTime') == pytest.approx(5)
    # entity 1 works 9-10 (then the machine fails), entity 2 works 15-18
    assert freq(r, 'M: Running') == pytest.approx(100 * 4 / 1500)
    assert sum(freq(r, f'M: {s}') for s in ('Running', 'Waiting', 'Jammed')) == pytest.approx(100)


def seize_model(state='Serving'):
    # Arrivals at 0, 10, ..., 90 seize R in the state "Serving" for 4 minutes.
    nodes = [create('c', 'C', const(10)),
             node('sz', 'Seize', name='Grab', priority='Medium(2)', resources=[{'resourceName': 'R', 'quantity': 1}],
                  resourceState=state),
             node('dl', 'Delay', name='Work', delay=const(4), allocation='Value Added'),
             node('rl', 'Release', name='Let Go', resources=[{'resourceName': 'R', 'quantity': 1}]),
             dispose('d', 'D')]
    m = model(nodes, chain('c', 'sz', 'dl', 'rl', 'd'), resources=[{**resource('R'), 'stateSet': 'RS'}], length=100)
    m['dataModules']['stateSets'] = [{'name': 'RS', 'states': [
        {'state': 'Serving', 'autoState': ''}, {'state': 'Busy', 'autoState': 'Busy'}, {'state': 'Idle', 'autoState': 'Idle'}]}]
    return m


def test_seize_puts_the_resource_in_a_named_state():
    r = run_replications(seize_model())
    assert freq(r, 'R: Serving') == pytest.approx(40)
    assert freq(r, 'R: Serving', 'Occurrences') == 10
    assert freq(r, 'R: Busy') == 0
    assert freq(r, 'R: Idle') == pytest.approx(60)


def test_states_are_checked():
    with pytest.raises(ModelError) as e:
        run_replications(seize_model('Smoking'))
    assert "state 'Smoking' is not in the StateSet of resource 'R'" in str(e.value.issues)

    m = seize_model()
    m['dataModules']['resources'][0]['stateSet'] = 'Ghost'
    with pytest.raises(ModelError) as e:
        run_replications(m)
    text = str(e.value.issues)
    assert "StateSet 'Ghost' does not exist" in text
    assert "needs a StateSet for resource 'R'" in text

    m = seize_model()
    m['dataModules']['stateSets'][0]['states'] += [{'state': 'Lazy', 'autoState': 'Idle'}, {'state': 'Odd', 'autoState': 'Sleeping'}]
    with pytest.raises(ModelError) as e:
        run_replications(m)
    text = str(e.value.issues)
    assert "'Idle' is linked to two states" in text
    assert "'Sleeping' (state 'Odd') is neither Idle, Busy, Failed, Inactive nor a failure" in text

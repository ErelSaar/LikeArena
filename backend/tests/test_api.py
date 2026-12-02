from fastapi.testclient import TestClient

from app.main import app
from tests.builders import chain, const, create, dispose, edge, mm1, model, node, process, resource

client = TestClient(app)


def test_simulate_success_shape():
    r = client.post('/api/simulate', json={'model': mm1(0.5, 1.0, length=2000, reps=2, warmup=100)})
    assert r.status_code == 200
    body = r.json()
    assert body['status'] == 'complete'
    res = body['results']
    assert res['replications'] == 2
    assert res['baseTimeUnit'] == 'Minutes'
    assert {'entities', 'processes', 'queues', 'resources', 'tallies', 'counters'} <= set(res['summary'])
    server = next(x for x in res['summary']['resources'] if x['name'] == 'Server')
    assert set(server['stats']['ScheduledUtilization']) == {'average', 'halfWidth', 'minimum', 'maximum'}
    assert body['events'] and body['events'][0]['action'] == 'create'


def test_simulate_without_event_log_gives_same_results():
    """Process Analyzer scenario runs skip the animation log; the statistics are identical."""
    m = mm1(0.5, 1.0, length=2000, reps=3, warmup=100)
    full = client.post('/api/simulate', json={'model': m}).json()
    lean = client.post('/api/simulate', json={'model': m, 'logEvents': False}).json()
    assert lean['events'] == []
    assert lean['results']['summary'] == full['results']['summary']
    assert len(lean['results']['perReplication']) == 3


def test_simulate_model_errors_are_422_with_module_ids():
    m = model([create('c', 'C', const(1)), process('p', 'P', const(1), [('Nope', 1)]), dispose('d', 'D')],
              chain('c', 'p', 'd'))
    r = client.post('/api/simulate', json={'model': m})
    assert r.status_code == 422
    detail = r.json()['detail']
    assert 'error' in detail['message']
    assert detail['errors'][0]['moduleId'] == 'p'


def test_simulate_runtime_error_is_422():
    m = model([create('c', 'C', const(1), max_arrivals=1),
               process('p', 'P', const(1), [('R', 1)], action='Delay Release'), dispose('d', 'D')],
              chain('c', 'p', 'd'), resources=[resource('R')])
    r = client.post('/api/simulate', json={'model': m})
    assert r.status_code == 422
    assert r.json()['detail']['errors'][0]['moduleId'] == 'p'


def test_simulate_rejects_code_injection_as_model_error():
    m = model([create('c', 'C', const(1), max_arrivals=1),
               node('a', 'Assign', name='A', assignments=[{'type': 'Attribute', 'attributeName': 'x',
                                                           'value': '__import__("os").system("id")'}]),
               dispose('d', 'D')], chain('c', 'a', 'd'))
    r = client.post('/api/simulate', json={'model': m})
    assert r.status_code == 422


def test_validate_endpoint():
    m = model([create('c', 'C', const(1)), dispose('d', 'D')], [])
    r = client.post('/api/validate', json={'model': m})
    body = r.json()
    assert body['valid'] is False
    assert body['errors'][0]['moduleId'] == 'c'
    ok = client.post('/api/validate', json={'model': model([create('c', 'C', const(1)), dispose('d', 'D')], [edge('c', 'd')])})
    assert ok.json() == {'valid': True, 'errors': [], 'warnings': []}

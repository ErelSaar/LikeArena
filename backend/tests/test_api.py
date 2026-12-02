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


def test_expression_check_uses_the_model_names():
    """Live check in the dialogs: the same errors as Check Model, and the names for the Expression Builder."""
    m = model([create('c', 'C', const(1)), process('p', 'Process 1', const(1), [('Teller', 1)]),
               node('a', 'Assign', name='Assign 1', assignments=[{'type': 'Attribute', 'attributeName': 'Size', 'value': '2'}]),
               dispose('d', 'D')], chain('c', 'p', 'a', 'd'), resources=[resource('Teller')])
    m['dataModules']['variables'] = [{'name': 'Bins', 'rows': 3, 'columns': ''}, {'name': 'Limit', 'initialValue': 5}]
    r = client.post('/api/expression', json={'model': m, 'expressions': [
        'NQ(Process 1.Queue) > Limit', 'Size + TRIA(1, 2, 3)', 'Bins(2) * 2', 'NR(Nurse)', 'Speed * 2', '(1 + 2', 'Bins + 1',
    ]})
    assert r.status_code == 200
    body = r.json()
    errors = [x['error'] for x in body['results']]
    assert errors[:3] == [None, None, None]
    assert "no resource named 'Nurse'" in errors[3]
    assert "Unknown name 'Speed'" in errors[4]
    assert "Expected ')'" in errors[5]
    assert 'needs an index' in errors[6]
    names = body['names']
    assert names['queues'] == ['Process 1.Queue']
    assert names['resources'] == ['Teller']
    assert names['attributes'] == ['Size']
    assert names['variables'] == [{'name': 'Bins', 'rows': 3, 'columns': 0}, {'name': 'Limit', 'rows': 0, 'columns': 0}]


def test_expression_check_on_a_malformed_model_checks_the_syntax():
    r = client.post('/api/expression', json={'model': {'dataModules': {'variables': [{'name': 'V', 'rows': 'x'}]}},
                                             'expressions': ['1 +', 'ABS(-2)']})
    assert r.status_code == 200
    assert [x['error'] is None for x in r.json()['results']] == [False, True]


def test_animation_pages_continue_the_simulate_log_exactly(monkeypatch):
    import app.engine.engine as eng
    from app.engine.replication import animation_page, run_replications
    m = mm1(0.9, 1.0, length=3000, warmup=0)
    monkeypatch.setattr(eng, 'MAX_EVENTS_LOGGED', 10**9)
    whole = run_replications(m)['events']
    monkeypatch.setattr(eng, 'MAX_EVENTS_LOGGED', 700)
    first = run_replications(m)
    assert first['eventsTruncated'] and first['events'] == whole[:700]
    pages, start = [first['events']], 700
    while start is not None:
        page = animation_page(m, start=start)
        pages.append(page['events'])
        start = page['next']
    assert len(pages) > 3
    assert [e for p in pages for e in p] == whole


def test_events_endpoint_pages_and_errors(monkeypatch):
    import app.engine.engine as eng
    monkeypatch.setattr(eng, 'MAX_EVENTS_LOGGED', 500)
    m = mm1(0.9, 1.0, length=2000, warmup=0)
    r1 = client.post('/api/events', json={'model': m, 'start': 500})
    assert r1.status_code == 200 and len(r1.json()['events']) == 500 and r1.json()['next'] == 1000
    last = client.post('/api/events', json={'model': m, 'start': 10**7}).json()
    assert last == {'events': [], 'next': None}
    bad = client.post('/api/events', json={'model': {'nodes': [], 'edges': []}})
    assert bad.status_code == 422

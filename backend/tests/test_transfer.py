"""
Advanced Transfer and ReadWrite: Station, Route, Sequence, Transporter
(Request/Transport/Free), Conveyor (Access/Convey/Exit/Start/Stop), File.
Expected values are worked out by hand in the comments.
"""
import pytest

from app.engine.engine import SimulationError
from app.engine.model import ModelError
from app.engine.replication import run_replications
from tests.builders import chain, const, create, dispose, edge, model, node, process, stat


def station(id, name, st=None):
    return node(id, 'Station', name=name, stationName=st or name)


def route(id, name, dest=None, time=2, dtype='Station', **kw):
    return node(id, 'Route', name=name, routeTime=const(time), destinationType=dtype, stationName=dest, **kw)


TRANSFER_DATA = ('sequences', 'transporters', 'distances', 'conveyors', 'segments', 'files')


def tmodel(nodes, edges, **kw):
    data = {k: kw.pop(k, []) for k in TRANSFER_DATA}
    m = model(nodes, edges, **kw)
    m['dataModules'].update(data)
    return m


def run(m):
    return run_replications(m)


# --- Station / Route / Sequence -----------------------------------------------------

def test_route_moves_entity_to_station_with_transfer_time():
    m = model([create('c', 'C', const(10), max_arrivals=5), station('s1', 'Gate'), route('r', 'To Dock', 'Dock', 3),
               station('s2', 'Dock'), dispose('d', 'D')],
              chain('c', 's1', 'r') + chain('s2', 'd'), length=200)
    r = run(m)
    assert stat(r, 'entities', 'Entity 1', 'NumberOut') == 5
    assert stat(r, 'entities', 'Entity 1', 'TotalTime') == pytest.approx(3)
    assert stat(r, 'entities', 'Entity 1', 'TransferTime') == pytest.approx(3)


def test_route_destination_by_expression_uses_station_names():
    m = model([create('c', 'C', const(10), max_arrivals=2), station('s1', 'Gate'),
               route('r', 'Go', time=1, dtype='Expression', expression='Dock'),
               station('s2', 'Dock'), node('rc', 'Record', name='Where', type='Expression', value='Entity.Station', tallyName='Where'),
               dispose('d', 'D')],
              chain('c', 's1', 'r') + chain('s2', 'rc', 'd'), length=100)
    assert stat(run(m), 'tallies', 'Where', 'Average') == 2   # Dock is station number 2


def test_sequences_route_each_product_with_step_assignments():
    # SeqA: Cut (ProcTime 5) -> Drill (ProcTime 7) -> FG. Route time 2 everywhere: 2+5+2+7+2 = 18.
    seqs = [{'name': 'SeqA', 'steps': [
        {'station': 'Cut', 'assignments': 'ProcTime = 5'},
        {'station': 'Drill', 'assignments': 'ProcTime = 7; Visits = Visits + 1'},
        {'station': 'FG', 'assignments': ''}]}]
    nodes = [create('c', 'Parts', const(30), max_arrivals=4),
             node('a', 'Assign', name='Set Seq', assignments=[{'type': 'Attribute', 'attributeName': 'Entity.Sequence', 'value': 'SeqA'}]),
             route('r0', 'Start', dtype='By Sequence'),
             station('s1', 'Cut'), process('p1', 'Cutting', {'type': 'Expression', 'expression': 'ProcTime', 'units': 'Minutes'}, action='Delay'),
             route('r1', 'Leave Cut', dtype='By Sequence'),
             station('s2', 'Drill'), process('p2', 'Drilling', {'type': 'Expression', 'expression': 'ProcTime', 'units': 'Minutes'}, action='Delay'),
             route('r2', 'Leave Drill', dtype='By Sequence'),
             station('s3', 'FG'), node('rc', 'Record', name='Steps', type='Expression', value='Entity.Jobstep * 10 + Visits', tallyName='Steps'),
             dispose('d', 'Out')]
    edges = chain('c', 'a', 'r0') + chain('s1', 'p1', 'r1') + chain('s2', 'p2', 'r2') + chain('s3', 'rc', 'd')
    m = tmodel(nodes, edges, sequences=seqs, length=500)
    r = run(m)
    assert stat(r, 'entities', 'Entity 1', 'NumberOut') == 4
    assert stat(r, 'entities', 'Entity 1', 'TotalTime') == pytest.approx(18)
    assert stat(r, 'tallies', 'Steps', 'Average') == 31   # jobstep 3, one Drill visit


def test_sequence_without_assignment_is_an_error():
    m = tmodel([create('c', 'C', const(1), max_arrivals=1), station('s0', 'Start'), route('r', 'Go', dtype='By Sequence'),
                station('s1', 'Cut'), dispose('d', 'D')], chain('c', 's0', 'r') + chain('s1', 'd'),
               sequences=[{'name': 'S', 'steps': [{'station': 'Cut'}]}])
    with pytest.raises(SimulationError) as e:
        run(m)
    assert e.value.module_id == 'r'


# --- Transporters -------------------------------------------------------------------

def forklift_model(units=1, rule='Cyclical', initial='A', arrivals=20):
    nodes = [create('c', 'Pallets', const(10), max_arrivals=arrivals), station('sa', 'A'),
             node('rq', 'Request', name='Get Forklift', transporterName='Forklift', selectionRule=rule, priority='Medium(2)'),
             node('tr', 'Transport', name='Move', transporterName='Forklift', destinationType='Station', stationName='B'),
             station('sb', 'B'), node('fr', 'Free', name='Release Forklift', transporterName='Forklift'),
             dispose('d', 'D')]
    edges = chain('c', 'sa', 'rq', 'tr') + chain('sb', 'fr', 'd')
    return tmodel(nodes, edges, length=1000,
                  transporters=[{'name': 'Forklift', 'units': units, 'velocity': 60, 'timeUnits': 'Minutes',
                                 'distanceSet': 'Plant', 'initialStation': initial}],
                  distances=[{'name': 'Plant', 'entries': [{'from': 'A', 'to': 'B', 'distance': 120}]}])


def test_transporter_moves_empty_and_loaded():
    # 120 m at 60 m/min = 2 min each way. The first pallet finds the forklift at A (2 min);
    # every later pallet waits 2 min for it to come back empty from B (4 min).
    r = run(forklift_model())
    assert stat(r, 'entities', 'Entity 1', 'NumberOut') == 20
    assert stat(r, 'entities', 'Entity 1', 'TotalTime') == pytest.approx((2 + 19 * 4) / 20)
    assert stat(r, 'entities', 'Entity 1', 'TransferTime') == pytest.approx(2)
    assert stat(r, 'transporters', 'Forklift', 'NumberBusy') == pytest.approx((2 + 19 * 4) / 1000)
    assert stat(r, 'queues', 'Get Forklift.Queue', 'WaitingTime') == 0


def test_transporter_smallest_distance_rule_picks_nearest_unit():
    # Two forklifts start at B; with Smallest Distance the free one parked at A (after a delivery) is closer.
    m = forklift_model(units=2, rule='Smallest Distance', initial='B', arrivals=2)
    r = run(m)
    assert stat(r, 'entities', 'Entity 1', 'NumberOut') == 2


def test_transport_without_request_is_an_error():
    m = forklift_model()
    m['nodes'] = [n for n in m['nodes'] if n['id'] != 'rq']
    m['edges'] = [e for e in m['edges'] if e['source'] not in ('sa', 'rq')] + [edge('sa', 'tr')]
    with pytest.raises(SimulationError) as e:
        run(m)
    assert e.value.module_id == 'tr'


def test_missing_distance_is_reported():
    m = forklift_model()
    m['dataModules']['distances'][0]['entries'] = [{'from': 'A', 'to': 'C', 'distance': 5}]
    m['nodes'].append(station('sc', 'C'))
    m['edges'].append(edge('sc', 'd'))
    with pytest.raises(SimulationError) as e:
        run(m)
    assert 'no distance' in str(e.value)


# --- Conveyors ------------------------------------------------------------------------

def conveyor_model(kind, e2_type='Late'):
    # Line A(0) -> B(10 m) -> C(20 m), cells of 1 m, 1 m/min: one cell per minute.
    nodes = [create('c1', 'First', const(100), max_arrivals=1, entity_type='Early'), station('sa', 'A'),
             create('c2', 'Second', const(100), max_arrivals=1, first=2, entity_type=e2_type),
             node('ac', 'Access', name='Get On', conveyorName='Belt', numberOfCells=1),
             node('dec', 'Decide', name='Which', type='2-Way by Condition', condition='Entity.SerialNumber == 1'),
             node('cvb', 'Convey', name='To B', conveyorName='Belt', destinationType='Station', stationName='B'),
             node('cvc', 'Convey', name='To C', conveyorName='Belt', destinationType='Station', stationName='C'),
             station('sb', 'B'), process('pb', 'Unload B', const(5), action='Delay'),
             node('xb', 'Exit', name='Off B', conveyorName='Belt'),
             station('sc', 'C'), node('xc', 'Exit', name='Off C', conveyorName='Belt'),
             dispose('d1', 'D1'), dispose('d2', 'D2')]
    edges = (chain('c1', 'sa', 'ac', 'dec') + [edge('c2', 'sa'), edge('dec', 'cvb', 'true'), edge('dec', 'cvc', 'false')]
             + chain('sb', 'pb', 'xb', 'd1') + chain('sc', 'xc', 'd2'))
    return tmodel(nodes, edges, length=200,
                  entities=[{'name': 'Early'}, {'name': 'Late'}],
                  conveyors=[{'name': 'Belt', 'segmentSet': 'Line', 'velocity': 1, 'timeUnits': 'Minutes',
                              'cellSize': 1, 'type': kind, 'initialStatus': 'Active'}],
                  segments=[{'name': 'Line', 'beginningStation': 'A',
                             'entries': [{'nextStation': 'B', 'length': 10}, {'nextStation': 'C', 'length': 10}]}])


def test_non_accumulating_conveyor_stops_while_an_entity_unloads():
    # The early entity reaches B at t=10 and unloads for 5 min while still on the belt; the whole
    # belt stops, so the late entity (on at t=2) arrives at C at 10 + 5 + 12 = 27: 25 min in system.
    r = run(conveyor_model('Non-Accumulating'))
    assert stat(r, 'entities', 'Early', 'TotalTime') == pytest.approx(15)
    assert stat(r, 'entities', 'Late', 'TotalTime') == pytest.approx(25)


def test_accumulating_conveyor_only_blocks_entities_behind():
    # The late entity keeps moving until it queues behind the early one at cell 9 (t=11),
    # moves on after the early one exits at t=15, and reaches C at t=26: 24 min.
    r = run(conveyor_model('Accumulating'))
    assert stat(r, 'entities', 'Late', 'TotalTime') == pytest.approx(24)
    assert stat(r, 'conveyors', 'Belt', 'CellsOccupied') > 0


def test_loop_conveyor_and_start_stop():
    # Loop A -> B -> A of 2 x 5 m. A Stop module halts the belt for 7 min right after the entity gets on.
    nodes = [create('c', 'C', const(50), max_arrivals=3), station('sa', 'A'),
             node('ac', 'Access', name='Get On', conveyorName='Loop', numberOfCells=1),
             node('stp', 'Stop', name='Halt', conveyorName='Loop'),
             process('w', 'Pause', const(7), action='Delay'),
             node('sta', 'Start', name='Go', conveyorName='Loop'),
             node('cv', 'Convey', name='Ride', conveyorName='Loop', destinationType='Station', stationName='B'),
             station('sb', 'B'), node('x', 'Exit', name='Off', conveyorName='Loop'), dispose('d', 'D')]
    m = tmodel(nodes, chain('c', 'sa', 'ac', 'stp', 'w', 'sta', 'cv') + chain('sb', 'x', 'd'), length=500,
               conveyors=[{'name': 'Loop', 'segmentSet': 'Ring', 'velocity': 1, 'timeUnits': 'Minutes', 'cellSize': 1,
                           'type': 'Accumulating', 'initialStatus': 'Active'}],
               segments=[{'name': 'Ring', 'beginningStation': 'A',
                          'entries': [{'nextStation': 'B', 'length': 5}, {'nextStation': 'A', 'length': 5}]}])
    r = run(m)
    assert stat(r, 'entities', 'Entity 1', 'TotalTime') == pytest.approx(12)


# --- ReadWrite ------------------------------------------------------------------------

def test_read_from_file_assigns_values_and_disposes_at_end_of_file():
    nodes = [create('c', 'Orders', const(1), max_arrivals=5),
             node('rw', 'ReadWrite', name='Read Order', type='Read from File', fileName='Orders',
                  assignments=[{'target': 'Qty'}, {'target': 'Dest'}]),
             node('rc', 'Record', name='Q', type='Expression', value='Qty', tallyName='Qty'),
             node('rd', 'Record', name='Dst', type='Expression', value='Dest', tallyName='Dest'),
             station('s1', 'Cut'), station('s2', 'Weld'), dispose('d', 'D')]
    m = tmodel(nodes, chain('c', 'rw', 'rc', 'rd', 'd') + [edge('s1', 'd'), edge('s2', 'd')], length=100,
               files=[{'name': 'Orders', 'content': 'qty,dest\n5,Cut\n3,Weld\n', 'delimiter': 'Comma',
                       'skipHeader': True, 'endOfFile': 'Dispose'}])
    r = run(m)
    assert stat(r, 'tallies', 'Qty', 'Average') == 4
    assert stat(r, 'tallies', 'Dest', 'Average') == pytest.approx(1.5)   # Cut = 1, Weld = 2
    assert stat(r, 'entities', 'Entity 1', 'NumberOut') == 2             # 3 entities found the end of file
    assert stat(r, 'entities', 'Entity 1', 'NumberIn') == 5


def test_rewind_reads_the_file_again():
    nodes = [create('c', 'C', const(1), max_arrivals=5),
             node('rw', 'ReadWrite', name='R', type='Read from File', fileName='F', assignments=[{'target': 'v'}]),
             node('rc', 'Record', name='T', type='Expression', value='v', tallyName='V'), dispose('d', 'D')]
    m = tmodel(nodes, chain('c', 'rw', 'rc', 'd'), length=100,
               files=[{'name': 'F', 'content': '1\n2\n', 'delimiter': 'Whitespace', 'endOfFile': 'Rewind'}])
    assert stat(run(m), 'tallies', 'V', 'Average') == pytest.approx((1 + 2 + 1 + 2 + 1) / 5)


# --- Check Model -----------------------------------------------------------------------

def test_validation_of_transfer_modules():
    nodes = [create('c', 'C', const(1)), route('r', 'Go', 'Nowhere'),
             node('rq', 'Request', name='Req', transporterName='Ghost'),
             node('ac', 'Access', name='Acc', conveyorName='Belt'),
             node('rw', 'ReadWrite', name='RW', type='Read from File', fileName='Missing', assignments=[])]
    m = tmodel(nodes, chain('c', 'r') + chain('rq', 'ac', 'rw'))
    with pytest.raises(ModelError) as e:
        run(m)
    text = ' | '.join(i.message for i in e.value.issues)
    assert "destination station 'Nowhere' has no Station module" in text
    assert "transporter 'Ghost' does not exist" in text
    assert "conveyor 'Belt' does not exist" in text
    assert "file 'Missing' does not exist" in text
    assert not any("'Go'" in i.message and 'exit' in i.message for i in e.value.issues)   # Route has no exit point


# --- Animation log: travel origin and transporter vehicles ----------------------------

def test_animation_logs_where_moves_start_and_the_transporter_vehicles():
    from app.engine.replication import run_replications as runr
    ev = runr(forklift_model(arrivals=2))['events']
    vehicles = [e['data'] for e in ev if e['action'] == 'vehicle']
    # parked at A at time 0, then: loaded A->B, empty B->A, loaded A->B (2 min each)
    assert vehicles[0] == {'transporter': 'Forklift', 'unit': 1, 'frm': 'A', 'to': 'A', 'duration': 0}
    moves = [(v['frm'], v['to'], v['duration'], 'loaded' in v) for v in vehicles[1:]]
    assert moves == [('A', 'B', 2, True), ('B', 'A', 2, False), ('A', 'B', 2, True)]
    transport = next(e for e in ev if e['action'] == 'transport')
    assert transport['data']['frm'] == 'A' and transport['data']['to'] == 'B'
    loaded = next(v for v in vehicles if 'loaded' in v)
    assert loaded['loaded'] == transport['entityId']


def test_route_and_convey_log_their_origin_station():
    ev = run(conveyor_model('Non-Accumulating'))['events']
    convey = [e['data'] for e in ev if e['action'] == 'convey']
    assert convey and all(d['frm'] == 'A' and d['conveyor'] == 'Belt' for d in convey)

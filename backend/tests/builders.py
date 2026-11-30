"""Small helpers to build LikeArena model dicts in tests."""
from __future__ import annotations

from typing import Any, Optional


def create(id: str, name: str, tba: dict, entity_type: str = 'Entity 1', max_arrivals: float = -1,
           per_arrival: Any = 1, first: float = 0) -> dict:
    return {'id': id, 'type': 'Create', 'position': {'x': 0, 'y': 0},
            'config': {'name': name, 'entityType': entity_type, 'timeBetweenArrivals': tba,
                       'entitiesPerArrival': per_arrival, 'maxArrivals': max_arrivals, 'firstCreation': first}}


def process(id: str, name: str, delay: dict, resources: Optional[list] = None, action: str = 'Seize Delay Release',
            priority: str = 'Medium(2)', allocation: str = 'Value Added') -> dict:
    return {'id': id, 'type': 'Process', 'position': {'x': 0, 'y': 0},
            'config': {'name': name, 'type': 'Standard', 'action': action, 'priority': priority,
                       'resources': [{'resourceName': r, 'quantity': q} for r, q in (resources or [])],
                       'delayType': delay.get('type'), 'delay': delay, 'units': delay.get('units', 'Minutes'),
                       'allocation': allocation}}


def node(_id: str, _module: str, /, **config: Any) -> dict:
    return {'id': _id, 'type': _module, 'position': {'x': 0, 'y': 0}, 'config': config}


def dispose(id: str, name: str, record: bool = True) -> dict:
    return node(id, 'Dispose', name=name, recordEntityStatistics=record)


def expo(mean: float, units: str = 'Minutes') -> dict:
    return {'type': 'EXPO', 'mean': mean, 'units': units}


def const(value: float, units: str = 'Minutes') -> dict:
    return {'type': 'Constant', 'value': value, 'units': units}


def chain(*ids: str) -> list[dict]:
    return [edge(a, b) for a, b in zip(ids, ids[1:])]


def edge(src: str, tgt: str, handle: str = 'out') -> dict:
    return {'id': f'{src}-{handle}-{tgt}', 'source': src, 'target': tgt, 'sourceHandle': handle, 'targetHandle': 'in'}


def resource(name: str, capacity: float = 1, type: str = 'Fixed Capacity', schedule: Optional[str] = None) -> dict:
    r = {'name': name, 'type': type, 'capacity': capacity, 'costPerBusy': 0, 'costPerHour': 0, 'costPerUse': 0}
    if schedule:
        r['scheduleName'] = schedule
    return r


def model(nodes: list, edges: list, resources: Optional[list] = None, length: float = 1000, reps: int = 1,
          warmup: float = 0, unit: str = 'Minutes', base_unit: Optional[str] = None, seed: int = 12345,
          queues: Optional[list] = None, variables: Optional[list] = None, schedules: Optional[list] = None,
          entities: Optional[list] = None, terminate: Optional[str] = None, hours_per_day: float = 24) -> dict:
    run = {'replications': reps, 'replicationLength': length, 'timeUnit': unit, 'warmupPeriod': warmup,
           'hoursPerDay': hours_per_day, 'terminateByCondition': terminate is not None, 'seed': seed}
    if terminate is not None:
        run['terminateCondition'] = terminate
    if base_unit:
        run['baseTimeUnit'] = base_unit
    return {
        'version': '1.0',
        'metadata': {'title': 'test', 'analyst': '', 'description': ''},
        'runSetup': run,
        'nodes': nodes,
        'edges': edges,
        'dataModules': {
            'entities': entities if entities is not None else [{'name': 'Entity 1', 'picture': 'Person', 'initialPicture': 'Person'}],
            'resources': resources or [], 'queues': queues or [], 'variables': variables or [],
            'schedules': schedules or [], 'sets': [],
        },
    }


def mm1(lam: float, mu: float, servers: int = 1, length: float = 20000, reps: int = 1, warmup: float = 1000,
        seed: int = 12345, queue_type: Optional[str] = None) -> dict:
    return model(
        [create('c', 'Arrive', expo(1 / lam)), process('p', 'Serve', expo(1 / mu), [('Server', 1)]), dispose('d', 'Depart')],
        chain('c', 'p', 'd'), resources=[resource('Server', servers)], length=length, reps=reps, warmup=warmup, seed=seed,
        queues=[{'name': 'Serve.Queue', 'type': queue_type, 'shared': False}] if queue_type else None)


def stat(result: dict, category: str, name: str, stat_name: str, key: str = 'average') -> Any:
    for row in result['results']['summary'][category]:
        if row['name'] == name:
            return row['stats'][stat_name][key]
    raise KeyError(f'{category}/{name} not in results')

"""
LikeArena discrete-event simulation engine (SimPy).

Implements the Arena Basic Process modules on a model compiled by
``model.compile_model``. Arena semantics that this engine follows:

* Every Process that seizes has its own queue "<Process>.Queue", ranked by the
  matching Queue data module (FIFO, LIFO, Lowest/Highest Attribute Value).
* A seize requests all listed resources at once and waits until every one has
  enough free units (Quantity). When a resource is freed, waiting heads of all
  queues are considered by Process priority (High(1) first), then by how long
  they have waited. Within one queue only the head can seize.
* Resources are held by the entity until released, also across modules
  ("Seize Delay" ... "Delay Release").
* Capacity can be fixed, infinite, or follow a Capacity schedule. When a
  schedule lowers capacity, busy units finish their work first (Arena's
  "Ignore" rule).
* Statistics are cleared at the end of the warm-up period.
"""
from __future__ import annotations

import math
import time
from typing import Any, Generator, Optional

import numpy as np
import simpy

from .expressions import CompiledExpression, ExpressionError
from .model import (
    CompiledModel, ConveyorSpec, NodeSpec, QueueSpec, ResourceSpec, ScheduleSpec, TransporterSpec,
)
from .statistics import Counter, Tally, TimePersistent

MAX_EVENTS_LOGGED = 20_000   # events per page of the animation log
MAX_TALLY_OBSERVATIONS = 100_000
DEFAULT_MAX_STEPS = 20_000_000


class SimulationError(Exception):
    """A modelling error found while running (e.g. releasing a resource that is not held)."""

    def __init__(self, message: str, module_id: Optional[str] = None):
        super().__init__(message)
        self.module_id = module_id


class SimulationLimitError(SimulationError):
    """The run exceeded the allowed computing time or number of events."""


# ---------------------------------------------------------------------------
# Runtime objects
# ---------------------------------------------------------------------------

class Entity:
    __slots__ = ('serial', 'type', 'create_time', 'attrs', 'picture', 'va', 'nva', 'wait',
                 'transfer', 'other', 'cost', 'held', 'members', 'station', 'sequence', 'jobstep', 'unit', 'slot')

    def __init__(self, serial: int, etype: str, create_time: float):
        self.serial = serial
        self.type = etype
        self.create_time = create_time
        self.attrs: dict[str, float] = {}
        self.picture = ''
        self.va = self.nva = self.wait = self.transfer = self.other = 0.0
        self.cost = [0.0] * 5                   # VA, NVA, Wait, Transfer, Other cost (Arena entity costing)
        self.held: dict[str, float] = {}
        self.members: Optional[list['Entity']] = None
        self.station: Optional[str] = None      # current station key (Advanced Transfer)
        self.sequence: Optional[int] = None     # Entity.Sequence
        self.jobstep = 0                        # Entity.Jobstep
        self.unit: Optional['TransporterUnit'] = None
        self.slot: Optional['ConveyorSlot'] = None

    def times(self) -> tuple[float, float, float, float, float]:
        return self.va, self.nva, self.wait, self.transfer, self.other

    def add_time(self, allocation: str, dt: float) -> None:
        if allocation == 'Value Added':
            self.va += dt
        elif allocation == 'Non-Value Added':
            self.nva += dt
        elif allocation == 'Transfer':
            self.transfer += dt
        elif allocation == 'Wait':
            self.wait += dt
        else:
            self.other += dt


ALLOC_INDEX = {'Value Added': 0, 'Non-Value Added': 1, 'Wait': 2, 'Transfer': 3, 'Other': 4}
COST_KEYS = ('VACost', 'NVACost', 'WaitCost', 'TransferCost', 'OtherCost')


class Waiter:
    __slots__ = ('entity', 'needs', 'event', 'enter_time', 'seq', 'priority', 'queue', 'group', 'resource_state')

    def __init__(self, entity: Entity, needs: list[tuple['ResourceState', float]], event: Optional[simpy.Event],
                 enter_time: float, seq: int, priority: float, queue: 'QueueState', group: Any = None,
                 resource_state: Optional[str] = None):
        self.entity = entity
        self.needs = needs
        self.event = event
        self.enter_time = enter_time
        self.seq = seq
        self.priority = priority
        self.queue = queue
        self.group = group
        self.resource_state = resource_state   # Seize "Resource State" (StateSet state while busy)


class QueueState:
    def __init__(self, spec: QueueSpec, now: float):
        self.spec = spec
        self.items: list[Waiter] = []
        self.length = TimePersistent(now, 0)
        self.waiting = Tally()

    def add(self, w: Waiter, now: float) -> None:
        self.items.append(w)
        self.length.update(now, len(self.items))

    def remove(self, w: Waiter, now: float) -> float:
        self.items.remove(w)
        self.length.update(now, len(self.items))
        waited = now - w.enter_time
        self.waiting.record(waited)
        return waited

    def ordered(self, attr_of: Any) -> list[Waiter]:
        """Waiting entities in ranking order (FIFO, LIFO or by attribute)."""
        d = self.spec.discipline
        if d == 'LIFO':
            return list(reversed(self.items))
        if d in ('Lowest Attribute Value', 'Highest Attribute Value') and self.spec.attribute:
            sign = 1.0 if d.startswith('Lowest') else -1.0
            return sorted(self.items, key=lambda w: (sign * attr_of(w.entity, self.spec.attribute), w.seq))
        return list(self.items)

    def head(self, attr_of: Any) -> Optional[Waiter]:
        if not self.items:
            return None
        d = self.spec.discipline
        if d == 'LIFO':
            return self.items[-1]
        if d in ('Lowest Attribute Value', 'Highest Attribute Value') and self.spec.attribute:
            sign = 1.0 if d.startswith('Lowest') else -1.0
            return min(self.items, key=lambda w: (sign * attr_of(w.entity, self.spec.attribute), w.seq))
        return self.items[0]


class ResourceState:
    def __init__(self, spec: ResourceSpec, now: float):
        self.spec = spec
        self.capacity = spec.capacity          # scheduled (or fixed) capacity
        self.busy = 0.0
        self.failed = 0                        # active failures (all units down)
        self.pending = 0                       # failures waiting for the resource to become idle (rule Wait)
        self.idle_event: Optional[simpy.Event] = None
        self.count_waits: dict[int, list] = {}   # id(failure) -> [target uses, uses so far, event]
        self.tp_busy = TimePersistent(now, 0)
        self.tp_sched = TimePersistent(now, 0 if math.isinf(self.capacity) else self.capacity)
        self.tp_util = TimePersistent(now, 0)
        self.tp_failed = TimePersistent(now, 0)
        self.seized = Counter()
        self.queues: list[QueueState] = []
        # Named states (Arena StateSet / Frequencies): current state, time and occurrences per state.
        self.seize_state: Optional[str] = None
        self.fail_names: list[str] = []
        self.on_state: Any = None              # callback(resource, state, kind) for the animation
        self.state, self.state_kind = self.current_state()
        self.state_since = now
        self.state_time: dict[str, float] = {n: 0.0 for n in self.state_names()}
        self.state_count: dict[str, int] = {n: 0 for n in self.state_names()}
        self.state_count[self.state] = 1

    def state_names(self) -> list[str]:
        """States reported for this resource: its StateSet, or the automatic states it can be in."""
        if self.spec.state_set is not None:
            return [n for n, _ in self.spec.state_set]
        names = ['Idle', 'Busy']
        if self.spec.failures:
            names.append('Failed')
        if self.spec.schedule is not None:
            names.append('Inactive')
        return names

    def _named(self, auto: str) -> Optional[str]:
        for name, a in self.spec.state_set or []:
            if a == auto:
                return name
        return None

    def current_state(self) -> tuple[str, str]:
        """(state name, kind) with kind idle / busy / failed / inactive / seize (a Seize Resource State)."""
        if self.failed:
            f = self.fail_names[-1].lower() if self.fail_names else ''
            return (self._named(f) or self._named('failed') or 'Failed'), 'failed'
        if self.busy > 1e-12:
            if self.seize_state:
                return self.seize_state, 'seize'
            return (self._named('busy') or 'Busy'), 'busy'
        if not math.isinf(self.capacity) and self.capacity <= 0:
            return (self._named('inactive') or 'Inactive'), 'inactive'
        return (self._named('idle') or 'Idle'), 'idle'

    def refresh_state(self, now: float) -> None:
        new, kind = self.current_state()
        if new == self.state:
            self.state_kind = kind
            return
        spent = now - self.state_since
        self.state_time[self.state] = self.state_time.get(self.state, 0.0) + spent
        if spent <= 0:
            self.state_count[self.state] -= 1   # left at once: not an occurrence
        self.state, self.state_kind, self.state_since = new, kind, now
        self.state_count[new] = self.state_count.get(new, 0) + 1
        if self.on_state:
            self.on_state(self, new, kind)

    def clear_states(self, now: float) -> None:
        self.state_time = {n: 0.0 for n in self.state_time}
        self.state_count = {n: 0 for n in self.state_count}
        self.state_count[self.state] = 1
        self.state_since = now

    def state_report(self, now: float, start: float) -> dict[str, dict[str, Optional[float]]]:
        total = now - start
        out: dict[str, dict[str, Optional[float]]] = {}
        for name in self.state_time:
            t = self.state_time[name] + (now - self.state_since if name == self.state else 0.0)
            n = self.state_count.get(name, 0)
            if name == self.state and now <= self.state_since and n > 0:
                n -= 1   # entered at the end of the run: lasted no time
            out[name] = {'Percent': 100.0 * t / total if total > 0 else 0.0, 'Occurrences': n,
                         'AverageTime': t / n if n else None}
        return out

    def free(self) -> float:
        if self.failed or self.pending:
            return -self.busy
        return self.capacity - self.busy

    def _util(self) -> float:
        if math.isinf(self.capacity):
            return 0.0
        if self.capacity <= 0:
            return 1.0 if self.busy > 0 else 0.0
        return self.busy / self.capacity

    def change_busy(self, now: float, delta: float) -> None:
        self.busy += delta
        self.tp_busy.update(now, self.busy)
        self.tp_util.update(now, self._util())
        if self.busy <= 1e-12:
            self.seize_state = None
        self.refresh_state(now)
        if self.busy <= 1e-12 and self.idle_event is not None and not self.idle_event.triggered:
            self.idle_event.succeed()

    def set_capacity(self, now: float, cap: float) -> None:
        self.capacity = cap
        self.tp_sched.update(now, cap)
        self.tp_util.update(now, self._util())
        self.refresh_state(now)


class TransporterUnit:
    __slots__ = ('index', 'location', 'busy', 'owner')

    def __init__(self, index: int, location: str):
        self.index = index
        self.location = location
        self.busy = False
        self.owner: Optional['TransporterState'] = None


class TransporterState:
    def __init__(self, spec: TransporterSpec, now: float):
        self.spec = spec
        self.units = [TransporterUnit(i, spec.initial) for i in range(spec.units)]
        for u in self.units:
            u.owner = self
        self.waiting: list[Waiter] = []
        self.busy = TimePersistent(now, 0)
        self.last_index = -1

    def distance(self, a: str, b: str) -> Optional[float]:
        if a == b:
            return 0.0
        return self.spec.distances.get((a, b))


class ConveyorSlot:
    __slots__ = ('entity', 'conveyor', 'front', 'size', 'moving', 'dest', 'event', 'start')

    def __init__(self, entity: Entity, conveyor: 'ConveyorState', front: int, size: int):
        self.entity = entity
        self.conveyor = conveyor
        self.front = front
        self.size = size
        self.moving = False
        self.dest: Optional[str] = None
        self.event: Optional[simpy.Event] = None
        self.start = 0.0


class ConveyorState:
    def __init__(self, spec: ConveyorSpec, now: float):
        self.spec = spec
        self.active = spec.active
        self.occ: dict[int, ConveyorSlot] = {}
        self.slots: list[ConveyorSlot] = []
        self.waiting: list[Waiter] = []
        self.kick: Optional[simpy.Event] = None
        self.cells = TimePersistent(now, 0)
        self.exit_freed: dict[int, float] = {}   # cell -> time it was freed by an Exit

    def cells_of(self, front: int, size: int) -> list[int]:
        n = self.spec.cells
        return [(front - k) % n for k in range(size)] if self.spec.loop else [front - k for k in range(size)]

    def next_cell(self, front: int) -> int:
        return (front + 1) % self.spec.cells if self.spec.loop else front + 1


class ProcessStats:
    def __init__(self) -> None:
        self.va, self.nva, self.wait, self.transfer, self.other, self.total = (Tally() for _ in range(6))
        self.number_in = Counter()
        self.number_out = Counter()

    def clear(self) -> None:
        for t in (self.va, self.nva, self.wait, self.transfer, self.other, self.total):
            t.clear()
        self.number_in.clear()
        self.number_out.clear()


class EntityTypeStats:
    def __init__(self, now: float) -> None:
        self.va, self.nva, self.wait, self.transfer, self.other, self.total = (Tally() for _ in range(6))
        self.costs = [Tally() for _ in range(6)]   # VA, NVA, Wait, Transfer, Other, Total cost per entity
        self.number_in = Counter()
        self.number_out = Counter()
        self.wip = TimePersistent(now, 0)

    def clear(self, now: float) -> None:
        for t in (self.va, self.nva, self.wait, self.transfer, self.other, self.total, *self.costs):
            t.clear()
        self.number_in.clear()
        self.number_out.clear()
        self.wip.clear(now)

    def record_times(self, e: Entity, now: float) -> None:
        self.va.record(e.va)
        self.nva.record(e.nva)
        self.wait.record(e.wait)
        self.transfer.record(e.transfer)
        self.other.record(e.other)
        self.total.record(now - e.create_time)
        for i, c in enumerate(e.cost):
            self.costs[i].record(c)
        self.costs[5].record(sum(e.cost))


def _tally_mean(t: Tally) -> Optional[float]:
    return t.mean() if t.n else None


# ---------------------------------------------------------------------------
# One replication
# ---------------------------------------------------------------------------

class Replication:
    """Runs one replication. Also the EvalContext for compiled expressions."""

    def __init__(self, cm: CompiledModel, rng: np.random.Generator, index: int,
                 log_events: bool = False, deadline: Optional[float] = None,
                 max_steps: int = DEFAULT_MAX_STEPS, log_skip: int = 0, stop_when_log_full: bool = False):
        self.cm = cm
        self.rng = rng
        self.index = index
        self.env = simpy.Environment()
        self.deadline = deadline
        self.max_steps = max_steps
        self.log_events = log_events
        self.events: list[dict[str, Any]] = []
        self.events_truncated = False
        # Animation log in pages: events are numbered in the order they happen; this
        # replication keeps those from log_skip on, at most MAX_EVENTS_LOGGED. The run is
        # deterministic, so re-running it gives the same numbering (POST /api/events).
        self.log_skip = log_skip
        self.log_seen = 0
        self.stop_when_log_full = stop_when_log_full
        self.logged_pictures: dict[int, str] = {}
        self.warnings: set[str] = set()
        self.serial = 0
        self.seq = 0
        self.stop_time: Optional[float] = None

        now = 0.0
        self.resources = {k: ResourceState(r, now) for k, r in cm.resources.items()}
        # Costing: rates are per hour, times are in base units.
        self.hours = cm.hours_per_base_unit
        self.holding = cm.holding_costs
        self.busy_rates = {k: r.busy_cost for k, r in cm.resources.items() if r.busy_cost}
        self.sys_cost = [0.0] * 5      # cost allocated to entities (holding + busy + use), by category
        self.sys_holding = 0.0
        self.queues = {k: QueueState(q, now) for k, q in cm.queues.items()}
        for node in cm.nodes.values():
            if node.type == 'Process' and node.c.get('seize'):
                q = self.queues[node.c['queue'].key]
                for rspec, _ in node.c['resources']:
                    if q not in self.resources[rspec.key].queues:
                        self.resources[rspec.key].queues.append(q)
        self.entity_stats: dict[str, EntityTypeStats] = {}
        for t in cm.entity_types:
            self._etype(t)
        self.process_stats = {n.id: ProcessStats() for n in cm.nodes.values() if n.type == 'Process'}
        self.counters: dict[str, Counter] = {}
        self.tallies: dict[str, Tally] = {}
        self.last_arrival: dict[str, float] = {}
        for n in cm.nodes.values():
            if n.type == 'Record':
                if n.c['rtype'] == 'Count':
                    self.counters.setdefault(n.c['counter'].lower(), Counter())
                elif 'tally' in n.c:
                    self.tallies.setdefault(n.c['tally'].lower(), Tally())
        self.counter_names = {n.c['counter'].lower(): n.c['counter'] for n in cm.nodes.values()
                              if n.type == 'Record' and n.c['rtype'] == 'Count'}
        self.tally_names = {n.c['tally'].lower(): n.c['tally'] for n in cm.nodes.values()
                            if n.type == 'Record' and 'tally' in n.c}
        self.variables: dict[str, Any] = {}
        self.variable_stats: dict[str, TimePersistent] = {}
        self.variable_freq: dict[str, dict[float, float]] = {}
        for k, v in cm.variables.items():
            if v.rows and v.cols:
                self.variables[k] = [v.initial[r * v.cols:(r + 1) * v.cols] for r in range(v.rows)]
            elif v.rows:
                self.variables[k] = list(v.initial)
            else:
                self.variables[k] = v.initial[0]
                if v.report:
                    self.variable_stats[k] = TimePersistent(0.0, v.initial[0])
                    self.variable_freq[k] = {}
        self.tally_obs: dict[str, list[float]] = {}
        self.batches: dict[str, dict[Any, list[Waiter]]] = {}
        self.transporters = {k: TransporterState(t, now) for k, t in cm.transporters.items()}
        self.conveyors = {k: ConveyorState(cv, now) for k, cv in cm.conveyors.items()}
        self.file_pos: dict[str, int] = {k: 0 for k in cm.files}
        self.number_to_station = {v: k for k, v in cm.station_numbers.items()}
        self.scan_holds = [n for n in cm.nodes.values() if n.type == 'Hold' and n.c.get('htype') == 'Scan for Condition']
        self.signal_holds = [n for n in cm.nodes.values() if n.type == 'Hold' and n.c.get('htype') == 'Wait for Signal']
        self.scan_pending = False

    # ----- EvalContext ---------------------------------------------------------
    def now(self) -> float:
        return self.env.now

    def variable(self, name: str, indices: tuple[int, ...]) -> float:
        if name not in self.variables:
            raise ExpressionError(f"Unknown variable '{name}'")
        v = self.variables[name]
        try:
            for i in indices:
                if i < 1:
                    raise IndexError
                v = v[i - 1]
        except (IndexError, TypeError):
            raise ExpressionError(f"Index {indices} is out of range for variable '{self.cm.variables[name].name}'") from None
        return float(v)

    def attribute(self, entity: Optional[Entity], name: str) -> float:
        if entity is None:
            raise ExpressionError(f"Attribute '{name}' is used where there is no entity")
        return entity.attrs.get(name, 0.0)

    def entity_value(self, entity: Optional[Entity], name: str) -> float:
        if entity is None:
            raise ExpressionError(f"'{name}' is used where there is no entity")
        if name == 'entity.createtime':
            return entity.create_time
        if name == 'entity.station':
            return float(self.cm.station_numbers.get(entity.station, 0)) if entity.station else 0.0
        if name == 'entity.sequence':
            return float(entity.sequence or 0)
        if name == 'entity.jobstep':
            return float(entity.jobstep)
        return float(entity.serial)

    def ref(self, func: str, name: str) -> float:
        if func == 'nq':
            q = self.queues.get(name)
            return float(len(q.items)) if q else 0.0
        if func in ('nr', 'mr'):
            r = self.resources.get(name)
            if r is None:
                raise ExpressionError(f"There is no resource named '{name}'")
            return r.busy if func == 'nr' else r.capacity
        c = self.counters.get(name)
        return c.value if c else 0.0

    def _attr_for_rank(self, entity: Entity, attr: str) -> float:
        return entity.attrs.get(attr, 0.0)

    # ----- helpers ---------------------------------------------------------------
    def _etype(self, name: str) -> EntityTypeStats:
        key = name
        if key not in self.entity_stats:
            self.entity_stats[key] = EntityTypeStats(self.env.now)
        return self.entity_stats[key]

    def _emit(self, ev: dict[str, Any]) -> None:
        n = self.log_seen
        self.log_seen += 1
        if n < self.log_skip:
            return
        if len(self.events) >= MAX_EVENTS_LOGGED:
            self.events_truncated = True
            return
        self.events.append(ev)

    def _log(self, entity: Entity, action: str, module_id: str, **data: Any) -> None:
        if not self.log_events:
            return
        ev = {'time': round(self.env.now, 9), 'entityId': f'e{entity.serial}', 'action': action, 'moduleId': module_id}
        # The animation learns an entity's picture from its first event and whenever it changes (Assign Picture).
        if entity.picture and self.logged_pictures.get(entity.serial) != entity.picture:
            self.logged_pictures[entity.serial] = entity.picture
            data['picture'] = entity.picture
        if action == 'dispose':
            self.logged_pictures.pop(entity.serial, None)
        if data:
            ev['data'] = data
        self._emit(ev)

    def _log_system(self, action: str, **data: Any) -> None:
        """Event without an entity (resource capacity, failures, transporter moves) for the animation."""
        if not self.log_events:
            return
        self._emit({'time': round(self.env.now, 9), 'entityId': '', 'action': action, 'moduleId': '', 'data': data})

    def _log_state(self, r: 'ResourceState', state: str, kind: str) -> None:
        self._log_system('state', resource=r.spec.name, state=state, kind=kind)

    def _station_label(self, key: Optional[str]) -> str:
        return self.cm.station_names.get(key, key) if key else ''

    def _eval(self, expr: CompiledExpression, entity: Optional[Entity], node: Optional[NodeSpec], what: str) -> float:
        try:
            v = expr(self, entity)
        except ExpressionError as e:
            where = f"'{node.name}': " if node else 'Run Setup: '
            raise SimulationError(f'{where}{what}: {e}', node.id if node else None) from None
        if math.isnan(v):
            where = f"'{node.name}': " if node else ''
            raise SimulationError(f'{where}{what} evaluated to an undefined number', node.id if node else None)
        return v

    def _new_entity(self, etype: str, count_in: bool = True) -> Entity:
        self.serial += 1
        e = Entity(self.serial, etype, self.env.now)
        e.picture = self.cm.initial_pictures.get(etype.lower(), '')
        st = self._etype(etype)
        if count_in:
            st.number_in.add()
        st.wip.add(self.env.now, 1)
        return e

    def _leave_wip(self, e: Entity) -> None:
        self._etype(e.type).wip.add(self.env.now, -1)

    def _next(self, node: NodeSpec, handle: str) -> str:
        return node.exits[handle]   # presence is guaranteed by compile_model

    def _set_scalar(self, key: str, value: float) -> None:
        tp = self.variable_stats.get(key)
        if tp is not None:
            now = self.env.now
            freq = self.variable_freq[key]
            if now > tp.last_time:
                freq[tp.value] = freq.get(tp.value, 0.0) + (now - tp.last_time)
            tp.update(now, value)
        self.variables[key] = value

    def _record_tally(self, key: str, value: float) -> None:
        self.tallies[key].record(value)
        obs = self.tally_obs.setdefault(key, [])
        if len(obs) < MAX_TALLY_OBSERVATIONS:
            obs.append(value)

    # ----- costing ------------------------------------------------------------------
    def _accrue(self, e: Entity, allocation: str, dt: float) -> None:
        """Add dt (base units) to the entity's time in this allocation, and its cost: the
        entity's holding cost plus the busy cost of every resource unit it holds."""
        e.add_time(allocation, dt)
        if dt <= 0:
            return
        hold = self.holding.get(e.type.lower(), 0.0)
        rate = hold
        if self.busy_rates and e.held:
            for k, qty in e.held.items():
                rate += self.busy_rates.get(k, 0.0) * qty
        if rate:
            cost = rate * dt * self.hours
            i = ALLOC_INDEX.get(allocation, 4)
            e.cost[i] += cost
            self.sys_cost[i] += cost
            self.sys_holding += hold * dt * self.hours

    def _charge(self, e: Entity, allocation: str, cost: float) -> None:
        i = ALLOC_INDEX.get(allocation, 4)
        e.cost[i] += cost
        self.sys_cost[i] += cost

    # ----- statistics reset at warm-up ------------------------------------------
    def _warmup(self) -> Generator:
        yield self.env.timeout(self.cm.run.warmup)
        now = self.env.now
        self.sys_cost = [0.0] * 5
        self.sys_holding = 0.0
        for st in self.entity_stats.values():
            st.clear(now)
        for ps in self.process_stats.values():
            ps.clear()
        for q in self.queues.values():
            q.length.clear(now)
            q.waiting.clear()
        for r in self.resources.values():
            r.tp_busy.clear(now)
            r.tp_sched.clear(now)
            r.tp_util.clear(now)
            r.tp_failed.clear(now)
            r.seized.clear()
            r.clear_states(now)
        for c in self.counters.values():
            c.clear()
        for t in self.tallies.values():
            t.clear()
        self.tally_obs.clear()
        for ts in self.transporters.values():
            ts.busy.clear(now)
        for cs in self.conveyors.values():
            cs.cells.clear(now)
        for k, tp in self.variable_stats.items():
            tp.clear(now)
            self.variable_freq[k] = {}

    # ----- resources ---------------------------------------------------------------
    def _try_allocate(self) -> None:
        """Serve waiting entities whose resources are all available (see module docstring)."""
        while True:
            heads = []
            for q in self.queues.values():
                h = q.head(self._attr_for_rank)
                if h is not None and h.needs:
                    heads.append(h)
            heads.sort(key=lambda w: (w.priority, w.enter_time, w.seq))
            for w in heads:
                if all(r.free() >= qty - 1e-12 for r, qty in w.needs):
                    now = self.env.now
                    waited = w.queue.remove(w, now)
                    self._accrue(w.entity, 'Wait', waited)
                    for r, qty in w.needs:
                        if w.resource_state:
                            r.seize_state = w.resource_state
                        r.change_busy(now, qty)
                        r.seized.add()
                        w.entity.held[r.spec.key] = w.entity.held.get(r.spec.key, 0.0) + qty
                    w.event.succeed(waited)
                    break
            else:
                return

    def _release(self, entity: Entity, res: ResourceState, qty: float, node: NodeSpec) -> None:
        held = entity.held.get(res.spec.key, 0.0)
        if held < qty - 1e-12:
            raise SimulationError(
                f"'{node.name}': the entity releases {qty:g} unit(s) of '{res.spec.name}' but holds {held:g}. "
                f"Seize it earlier (e.g. with a 'Seize Delay' process).", node.id)
        entity.held[res.spec.key] = held - qty
        if entity.held[res.spec.key] <= 1e-12:
            del entity.held[res.spec.key]
        res.change_busy(self.env.now, -qty)
        for wait in res.count_waits.values():
            wait[1] += 1
            if wait[1] >= wait[0] and not wait[2].triggered:
                wait[2].succeed()
        self._try_allocate()
        self._request_scan()

    def _schedule_capacity(self, res: ResourceState, sch: ScheduleSpec) -> Generator:
        while True:
            value, next_change = sch.value_at(self.env.now)
            if value != res.capacity:
                self._log_system('capacity', resource=res.spec.name, capacity=value)
            res.set_capacity(self.env.now, value)
            self._try_allocate()
            yield self.env.timeout(max(0.0, next_change - self.env.now))

    # ----- Create --------------------------------------------------------------------
    def _schedule_iat(self, sch: ScheduleSpec) -> float:
        """Time to next arrival for a nonstationary Poisson process whose rate
        (arrivals per hour, Arena convention) follows the schedule."""
        from .distributions import time_unit_factor
        per_base = time_unit_factor(self.cm.run.base_unit, 'Hours', self.cm.run.hours_per_day)
        t = self.env.now
        horizon = t + 1000 * sch.cycle
        while t < horizon:
            rate_per_hour, change = sch.value_at(t)
            rate = rate_per_hour * per_base
            if rate > 0:
                gap = float(self.rng.exponential(1.0 / rate))
                if t + gap < change:
                    return t + gap - self.env.now
            t = change
        return math.inf

    def _create(self, node: NodeSpec) -> Generator:
        c = node.c
        env = self.env
        if c['first'] > 0:
            yield env.timeout(c['first'])
        created = 0
        target = self._next(node, 'out')
        while created < c['max_arrivals']:
            n_raw = self._eval(c['per_arrival'], None, node, 'Entities per Arrival')
            if n_raw < 0 or n_raw != int(n_raw):
                raise SimulationError(f"'{node.name}': Entities per Arrival must be a whole number >= 0 (got {n_raw:g}).", node.id)
            n = int(min(n_raw, c['max_arrivals'] - created))
            for _ in range(n):
                e = self._new_entity(c['entity_type'])
                self._log(e, 'create', node.id, type=e.type)
                env.process(self._flow(e, target))
            created += n
            if created >= c['max_arrivals']:
                return
            if c['tba'].kind == 'Schedule':
                gap = self._schedule_iat(c['schedule'])
                if math.isinf(gap):
                    return
            else:
                gap = self._eval_dist(c['tba'], None, node, 'Time Between Arrivals') * c['tba_factor']
            yield env.timeout(gap)

    def _eval_dist(self, d: Any, entity: Optional[Entity], node: NodeSpec, what: str) -> float:
        try:
            v = d.sample(self, entity)
        except ExpressionError as e:
            raise SimulationError(f"'{node.name}': {what}: {e}", node.id) from None
        if math.isnan(v):
            raise SimulationError(f"'{node.name}': {what} is undefined", node.id)
        if v < 0:
            self.warnings.add(f"'{node.name}': {what} sampled a negative value; 0 was used.")
            v = 0.0
        return v

    # ----- entity flow ------------------------------------------------------------------
    def _flow(self, entity: Entity, node_id: Optional[str]) -> Generator:
        """Moves one entity from module to module until it is disposed or absorbed."""
        terminate = self.cm.run.terminate
        while node_id is not None and entity is not None:
            node_id, _, entry = node_id.partition('#')   # 'id#in2': entry point of a Match module
            node = self.cm.nodes[node_id]
            if node.type == 'Match':
                node_id = yield from self._match(entity, node, entry or 'in1')
            elif node.type in GENERATOR_MODULES:
                node_id = yield from GENERATOR_MODULES[node.type](self, entity, node)
            else:
                entity, node_id = self._instant(entity, node)
            if self.scan_holds:
                self._request_scan()
            if terminate is not None and self.stop_time is None and self._eval(terminate, None, None, 'terminating condition') != 0:
                self.stop_time = self.env.now

    def _instant(self, e: Entity, node: NodeSpec) -> tuple[Optional[Entity], Optional[str]]:
        t = node.type
        c = node.c
        if t == 'Dispose':
            self._log(e, 'dispose', node.id)
            st = self._etype(e.type)
            st.number_out.add()
            if c['record']:
                st.record_times(e, self.env.now)
            self._leave_wip(e)
            if e.held:
                names = ', '.join(self.cm.resources[k].name for k in e.held)
                raise SimulationError(f"'{node.name}': an entity was disposed while still holding {names}. "
                                      f"Release resources before disposing.", node.id)
            if e.unit is not None:
                raise SimulationError(f"'{node.name}': an entity was disposed while it still has transporter "
                                      f"'{e.unit.owner.spec.name}'. Use a Free module first.", node.id)
            if e.slot is not None:
                raise SimulationError(f"'{node.name}': an entity was disposed while still on conveyor "
                                      f"'{e.slot.conveyor.spec.name}'. Use an Exit module first.", node.id)
            return None, None
        if t == 'Station':
            e.station = c['station']
            self._log(e, 'station', node.id)
            return e, self._next(node, 'out')
        if t == 'Free':
            self._free(e, node)
            return e, self._next(node, 'out')
        if t == 'Exit':
            self._exit_conveyor(e, node)
            return e, self._next(node, 'out')
        if t in ('Start', 'Stop'):
            cs = self.conveyors[c['conveyor']]
            cs.active = t == 'Start'
            self._kick(cs)
            self._log(e, t.lower(), node.id)
            return e, self._next(node, 'out')
        if t == 'ReadWrite':
            return self._read(e, node)
        if t == 'Signal':
            self._signal(e, node)
            return e, self._next(node, 'out')
        if t == 'Decide':
            return e, self._decide(e, node)
        if t == 'Assign':
            self._assign(e, node)
            return e, self._next(node, 'out')
        if t == 'Record':
            self._record(e, node)
            return e, self._next(node, 'out')
        if t == 'Batch':
            return self._batch(e, node)
        if t == 'Separate':
            return self._separate(e, node)
        if t == 'Create':
            raise SimulationError(f"'{node.name}': entities cannot enter a Create module.", node.id)
        raise SimulationError(f"Module type '{t}' is not supported.", node.id)

    # ----- Process ---------------------------------------------------------------------
    def _process(self, e: Entity, node: NodeSpec) -> Generator:
        c = node.c
        env = self.env
        ps = self.process_stats.get(node.id)   # Seize / Delay / Release modules keep no Process statistics
        if ps:
            ps.number_in.add()
        self._log(e, 'enter', node.id)
        waited = 0.0
        needs: list[tuple[ResourceState, float]] = []
        for rspec, qexpr in c['resources']:
            qty = self._eval(qexpr, e, node, f"quantity of '{rspec.name}'")
            if qty <= 0 or qty != int(qty):
                raise SimulationError(f"'{node.name}': quantity of '{rspec.name}' must be a whole number >= 1 (got {qty:g}).", node.id)
            needs.append((self.resources[rspec.key], qty))

        if c['seize']:
            for r, qty in needs:
                if not math.isinf(r.capacity) and r.spec.schedule is None and qty > r.capacity:
                    raise SimulationError(f"'{node.name}': needs {qty:g} unit(s) of '{r.spec.name}', which has capacity {r.capacity:g}.", node.id)
            prio = self._eval(c['priority'], e, node, 'Priority')
            q = self.queues[c['queue'].key]
            self.seq += 1
            w = Waiter(e, needs, env.event(), env.now, self.seq, prio, q, resource_state=c.get('resource_state'))
            q.add(w, env.now)
            self._log(e, 'queue', node.id)
            self._try_allocate()
            waited = yield w.event
            self._log(e, 'seize', node.id, resources=[[r.spec.name, qty] for r, qty in needs])
            for r, _ in needs:
                if r.spec.use_cost:
                    self._charge(e, c['allocation'] if node.type == 'Process' else 'Value Added', r.spec.use_cost)

        delay = 0.0
        if c['delay_enabled']:
            delay = self._eval_dist(c['delay'], e, node, 'Delay') * c['delay_factor']
            if delay > 0:
                self._log(e, 'delay', node.id, duration=delay)
                yield env.timeout(delay)
            self._accrue(e, c['allocation'], delay)

        if c['release']:
            for r, qty in needs:
                self._release(e, r, qty, node)
            self._log(e, 'release', node.id, resources=[[r.spec.name, qty] for r, qty in needs])

        alloc = c['allocation']
        if ps:
            ps.va.record(delay if alloc == 'Value Added' else 0.0)
            ps.nva.record(delay if alloc == 'Non-Value Added' else 0.0)
            ps.transfer.record(delay if alloc == 'Transfer' else 0.0)
            ps.other.record(delay if alloc == 'Other' else 0.0)
            ps.wait.record(waited + (delay if alloc == 'Wait' else 0.0))
            ps.total.record(waited + delay)
            ps.number_out.add()
        return self._next(node, 'out')

    # ----- Decide ------------------------------------------------------------------------
    def _decide(self, e: Entity, node: NodeSpec) -> str:
        c = node.c
        dtype = c['dtype']
        if dtype == '2-Way by Chance':
            handle = 'true' if self.rng.random() < c['p'] else 'false'
        elif dtype == '2-Way by Condition':
            handle = 'true' if self._eval(c['cond'], e, node, 'Condition') != 0 else 'false'
        elif dtype == 'N-Way by Chance':
            r = self.rng.random()
            acc = 0.0
            handle = 'else'
            for i, p in enumerate(c['probs']):
                acc += p
                if r < acc:
                    handle = f'cond{i}'
                    break
        else:
            handle = 'else'
            for i, cond in enumerate(c['conds']):
                if self._eval(cond, e, node, f'condition {i + 1}') != 0:
                    handle = f'cond{i}'
                    break
        self._log(e, 'decide', node.id, exit=handle)
        return self._next(node, handle)

    # ----- Assign ------------------------------------------------------------------------
    def _assign(self, e: Entity, node: NodeSpec) -> None:
        for kind, key, indices, value in node.c['items']:
            if kind == 'attribute' and key in SYSTEM_ATTRIBUTES:
                self._set_system(e, key, self._eval(value, e, node, f"value for {key}"), node)
            elif kind == 'attribute':
                e.attrs[key] = self._eval(value, e, node, f"value for attribute '{key}'")
            elif kind == 'variable':
                v = self._eval(value, e, node, f"value for variable '{key}'")
                idx = [int(self._eval(i, e, node, 'index')) for i in indices]
                if not idx:
                    self._set_scalar(key, v)
                else:
                    try:
                        if min(idx) < 1:
                            raise IndexError
                        if len(idx) == 1:
                            self.variables[key][idx[0] - 1] = v
                        else:
                            self.variables[key][idx[0] - 1][idx[1] - 1] = v
                    except IndexError:
                        raise SimulationError(f"'{node.name}': index {tuple(idx)} is out of range for variable '{self.cm.variables[key].name}'.", node.id) from None
            elif kind == 'entity_type':
                if key != e.type:
                    self._leave_wip(e)
                    e.type = key
                    self._etype(key).wip.add(self.env.now, 1)
            elif kind == 'picture':
                e.picture = key
        self._log(e, 'assign', node.id, type=e.type)

    # ----- Record ------------------------------------------------------------------------
    def _record(self, e: Entity, node: NodeSpec) -> None:
        c = node.c
        rtype = c['rtype']
        now = self.env.now
        if rtype == 'Count':
            self.counters[c['counter'].lower()].add(self._eval(c['value'], e, node, 'Value'))
        elif rtype == 'Time Interval':
            self._record_tally(c['tally'].lower(), now - e.attrs.get(c['attr'], 0.0))
        elif rtype == 'Time Between':
            last = self.last_arrival.get(node.id)
            if last is not None:
                self._record_tally(c['tally'].lower(), now - last)
            self.last_arrival[node.id] = now
        elif rtype == 'Expression':
            self._record_tally(c['tally'].lower(), self._eval(c['value'], e, node, 'Value'))
        else:  # Entity Statistics
            self._etype(e.type).record_times(e, now)
        self._log(e, 'record', node.id)

    # ----- Batch -------------------------------------------------------------------------
    def _batch(self, e: Entity, node: NodeSpec) -> tuple[Optional[Entity], Optional[str]]:
        c = node.c
        now = self.env.now
        size = self._eval(c['size'], e, node, 'Batch Size')
        if size < 1 or size != int(size):
            raise SimulationError(f"'{node.name}': Batch Size must be a whole number >= 1 (got {size:g}).", node.id)
        size = int(size)
        group = e.attrs.get(c['by_attr'], 0.0) if c['by_attr'] else None
        q = self.queues[c['queue'].key]
        groups = self.batches.setdefault(node.id, {})
        waiting = groups.setdefault(group, [])
        self.seq += 1
        w = Waiter(e, [], None, now, self.seq, 0.0, q, group)
        waiting.append(w)
        q.add(w, now)
        self._log(e, 'batch_wait', node.id)
        if len(waiting) < size:
            return None, None   # waits in the batch queue; the batch continues with the last arrival

        members_w = waiting[:size]
        del waiting[:size]
        members: list[Entity] = []
        for mw in members_w:
            self._accrue(mw.entity, 'Wait', q.remove(mw, now))
            members.append(mw.entity)
            self._leave_wip(mw.entity)
            if mw.entity.held:
                raise SimulationError(f"'{node.name}': an entity holding a resource cannot be batched.", node.id)

        crit = c['criterion']
        source = members[0] if crit == 'First' else members[-1]
        rep = self._new_entity(c['rep_type'] or source.type, count_in=False)
        rep.create_time = source.create_time
        rep.picture = source.picture
        if c['temporary']:
            rep.attrs = dict(source.attrs)
            rep.members = members
        else:
            rep.va, rep.nva, rep.wait, rep.transfer, rep.other = source.times()
            rep.cost = list(source.cost)
            rep.attrs = dict(source.attrs)
        if crit in ('Sum', 'Product'):
            keys = set().union(*(m.attrs.keys() for m in members))
            for k in keys:
                vals = [m.attrs.get(k, 0.0) for m in members]
                rep.attrs[k] = float(sum(vals)) if crit == 'Sum' else float(math.prod(vals))
        self._log(rep, 'batch', node.id, members=[f'e{m.serial}' for m in members], type=rep.type)
        return rep, self._next(node, 'out')

    # ----- Separate ----------------------------------------------------------------------
    def _separate(self, e: Entity, node: NodeSpec) -> tuple[Optional[Entity], Optional[str]]:
        c = node.c
        if c['split']:
            if not e.members:
                return e, self._next(node, 'original')   # not a temporary batch: passes through
            self._leave_wip(e)
            target = self._next(node, 'original')
            for m in e.members:
                m.va += e.va
                m.nva += e.nva
                m.wait += e.wait
                m.transfer += e.transfer
                m.other += e.other
                m.cost = [a + b for a, b in zip(m.cost, e.cost)]
                if not c['retain']:
                    m.attrs = dict(e.attrs)
                self._etype(m.type).wip.add(self.env.now, 1)
                self._log(m, 'split', node.id, type=m.type)
                self.env.process(self._flow(m, target))
            if e.held:
                raise SimulationError(f"'{node.name}': a batch holding a resource cannot be split.", node.id)
            return None, None

        n = self._eval(c['dups'], e, node, '# of Duplicates')
        if n < 0 or n != int(n):
            raise SimulationError(f"'{node.name}': # of Duplicates must be a whole number >= 0 (got {n:g}).", node.id)
        dup_target = self._next(node, 'duplicate')
        for _ in range(int(n)):
            d = self._new_entity(e.type)
            d.create_time = e.create_time
            d.attrs = dict(e.attrs)
            d.picture = e.picture
            d.va, d.nva, d.wait, d.transfer, d.other = e.times()
            d.cost = list(e.cost)
            self._log(d, 'duplicate', node.id, original=f'e{e.serial}', type=d.type)
            self.env.process(self._flow(d, dup_target))
        return e, self._next(node, 'original')

    # ----- Advanced Process: Hold / Signal / Match / failures ---------------------------
    def _request_scan(self) -> None:
        """Re-checks Scan for Condition holds after the current instant's events (Arena
        evaluates scan conditions after every event)."""
        if self.scan_holds and not self.scan_pending:
            self.scan_pending = True
            self.env.process(self._scan())

    def _scan(self) -> Generator:
        yield self.env.timeout(0)
        self.scan_pending = False
        released = False
        for node in self.scan_holds:
            q = self.queues[node.c['queue'].key]
            w = q.head(self._attr_for_rank)
            if w is not None and self._eval(node.c['cond'], w.entity, node, 'Condition') != 0:
                self._accrue(w.entity, 'Wait', q.remove(w, self.env.now))
                w.event.succeed()
                released = True
        if released:
            self._request_scan()   # one entity per hold at a time, then re-check

    def _hold(self, e: Entity, node: NodeSpec) -> Generator:
        c = node.c
        q = self.queues[c['queue'].key]
        if c['htype'] == 'Scan for Condition':
            if not q.items and self._eval(c['cond'], e, node, 'Condition') != 0:
                return self._next(node, 'out')
            group = None
        else:
            group = self._eval(c['value'], e, node, 'Wait for Value')
        self.seq += 1
        w = Waiter(e, [], self.env.event(), self.env.now, self.seq, 0.0, q, group)
        q.add(w, self.env.now)
        self._log(e, 'hold', node.id)
        if c['htype'] == 'Scan for Condition':
            self._request_scan()
        yield w.event
        return self._next(node, 'out')

    def _signal(self, e: Entity, node: NodeSpec) -> None:
        c = node.c
        value = self._eval(c['value'], e, node, 'Signal Value')
        limit = self._eval(c['limit'], e, node, 'Limit') if c['limit'] is not None else math.inf
        for hold in self.signal_holds:
            q = self.queues[hold.c['queue'].key]
            hold_limit = self._eval(hold.c['limit'], None, hold, 'Limit') if hold.c['limit'] is not None else math.inf
            n = 0
            for w in q.ordered(self._attr_for_rank):
                if n >= min(limit, hold_limit):
                    break
                if w.group == value:
                    self._accrue(w.entity, 'Wait', q.remove(w, self.env.now))
                    w.event.succeed()
                    n += 1
        self._log(e, 'signal', node.id, value=value)

    def _match(self, e: Entity, node: NodeSpec, entry: str) -> Generator:
        c = node.c
        try:
            idx = int(entry[2:]) - 1
        except ValueError:
            idx = 0
        if not 0 <= idx < c['n']:
            raise SimulationError(f"'{node.name}': entry point {entry} does not exist.", node.id)
        q = self.queues[c['queues'][idx].key]
        value = e.attrs.get(c['attr'], 0.0) if c['attr'] else None
        self.seq += 1
        w = Waiter(e, [], self.env.event(), self.env.now, self.seq, 0.0, q, value)
        q.add(w, self.env.now)
        self._log(e, 'match_wait', node.id)
        self._try_match(node)
        yield w.event
        return self._next(node, f'out{idx + 1}')

    def _try_match(self, node: NodeSpec) -> None:
        qs = [self.queues[qs.key] for qs in node.c['queues']]
        while all(q.items for q in qs):
            if node.c['attr'] is None:
                group = [q.ordered(self._attr_for_rank)[0] for q in qs]
            else:
                group = None
                for first in qs[0].ordered(self._attr_for_rank):
                    others = [next((w for w in q.ordered(self._attr_for_rank) if w.group == first.group), None) for q in qs[1:]]
                    if all(o is not None for o in others):
                        group = [first] + others
                        break
                if group is None:
                    return
            for q, w in zip(qs, group):
                self._accrue(w.entity, 'Wait', q.remove(w, self.env.now))
                w.event.succeed()

    def _failure(self, res: ResourceState, f: Any, rule: str) -> Generator:
        env = self.env
        while True:
            if f.kind == 'Time':
                up = self._eval_failure(f.up, f, res, 'time between failures') * f.up_factor
                yield env.timeout(max(0.0, up))
            else:
                target = self._eval_failure(f.count, f, res, 'count')
                if target < 1:
                    raise SimulationError(f"Failure '{f.name}': count must be >= 1 (got {target:g}).")
                ev = env.event()
                res.count_waits[id(f)] = [int(target), 0, ev]
                yield ev
                del res.count_waits[id(f)]
            if rule == 'Wait':
                res.pending += 1
                while res.busy > 1e-12:
                    res.idle_event = env.event()
                    yield res.idle_event
                res.pending -= 1
            res.failed += 1
            res.fail_names.append(f.name)
            res.tp_failed.update(env.now, 1)
            res.refresh_state(env.now)
            self._log_system('fail', resource=res.spec.name)
            down = self._eval_failure(f.down, f, res, 'down time') * f.down_factor
            yield env.timeout(max(0.0, down))
            res.failed -= 1
            res.fail_names.remove(f.name)
            if not res.failed:
                res.tp_failed.update(env.now, 0)
                self._log_system('repair', resource=res.spec.name)
            res.refresh_state(env.now)
            self._try_allocate()
            self._request_scan()

    def _eval_failure(self, expr: CompiledExpression, f: Any, res: ResourceState, what: str) -> float:
        try:
            return expr(self, None)
        except ExpressionError as e:
            raise SimulationError(f"Failure '{f.name}' of resource '{res.spec.name}': {what}: {e}") from None

    # ----- Advanced Transfer: stations, routes, sequences ------------------------------
    def _set_system(self, e: Entity, key: str, value: float, node: NodeSpec) -> None:
        if key == 'entity.sequence':
            n = int(value)
            if n not in self.cm.sequences:
                raise SimulationError(f"'{node.name}': there is no sequence number {value:g}.", node.id)
            e.sequence, e.jobstep = n, 0
        elif key == 'entity.jobstep':
            e.jobstep = int(value)
        else:
            e.station = self._station_by_number(value, node)

    def _station_by_number(self, value: float, node: NodeSpec) -> str:
        key = self.number_to_station.get(int(value)) if value == int(value) else None
        if key is None:
            raise SimulationError(f"'{node.name}': {value:g} is not a station number.", node.id)
        return key

    def _set_target(self, e: Entity, target: tuple, value: float, node: NodeSpec) -> None:
        kind, key, indices = target
        if kind == 'system':
            self._set_system(e, key, value, node)
        elif kind == 'attribute':
            e.attrs[key] = value
        else:
            idx = [int(self._eval(i, e, node, 'index')) for i in indices]
            try:
                if not idx:
                    self._set_scalar(key, value)
                elif min(idx) < 1:
                    raise IndexError
                elif len(idx) == 1:
                    self.variables[key][idx[0] - 1] = value
                else:
                    self.variables[key][idx[0] - 1][idx[1] - 1] = value
            except IndexError:
                raise SimulationError(f"'{node.name}': index {tuple(idx)} is out of range for variable "
                                      f"'{self.cm.variables[key].name}'.", node.id) from None

    def _destination(self, e: Entity, node: NodeSpec) -> str:
        kind, arg = node.c['dest']
        if kind == 'station':
            return arg
        if kind == 'sequence':
            if not e.sequence:
                raise SimulationError(f"'{node.name}': the entity has no sequence. Assign Entity.Sequence first.", node.id)
            seq = self.cm.sequences[e.sequence]
            e.jobstep += 1
            if e.jobstep > len(seq.steps):
                raise SimulationError(f"'{node.name}': sequence '{seq.name}' has no step {e.jobstep}.", node.id)
            step = seq.steps[e.jobstep - 1]
            for target_kind, key, indices, value in step.assignments:
                self._set_target(e, (target_kind, key, indices), self._eval(value, e, node, f"sequence '{seq.name}' assignment"), node)
            return step.station
        value = e.attrs.get(arg, 0.0) if kind == 'attribute' else self._eval(arg, e, node, 'destination')
        return self._station_by_number(value, node)

    def _station_node(self, key: str, node: NodeSpec) -> str:
        nid = self.cm.stations.get(key)
        if nid is None:
            raise SimulationError(f"'{node.name}': station '{key}' has no Station module.", node.id)
        return nid

    def _route(self, e: Entity, node: NodeSpec) -> Generator:
        dest = self._destination(e, node)
        t = self._eval_dist(node.c['time'], e, node, 'Route Time') * node.c['time_factor']
        self._log(e, 'route', node.id, frm=self._station_label(e.station), to=self.cm.station_names.get(dest, dest), duration=t)
        if t > 0:
            yield self.env.timeout(t)
        self._accrue(e, 'Transfer', t)
        e.station = dest
        return self._station_node(dest, node)

    # ----- transporters -------------------------------------------------------------------
    def _need_station(self, e: Entity, node: NodeSpec) -> str:
        if e.station is None:
            raise SimulationError(f"'{node.name}': the entity is not at a station. Send it through a Station "
                                  f"module first.", node.id)
        return e.station

    def _distance(self, ts: TransporterState, a: str, b: str, node: NodeSpec) -> float:
        d = ts.distance(a, b)
        if d is None:
            names = self.cm.station_names
            raise SimulationError(f"'{node.name}': transporter '{ts.spec.name}' has no distance from "
                                  f"'{names.get(a, a)}' to '{names.get(b, b)}' in its distance set.", node.id)
        return d

    def _request(self, e: Entity, node: NodeSpec) -> Generator:
        c = node.c
        ts = self.transporters[c['transporter']]
        self._need_station(e, node)
        if e.unit is not None:
            raise SimulationError(f"'{node.name}': the entity already has a transporter.", node.id)
        q = self.queues[c['queue'].key]
        self.seq += 1
        w = Waiter(e, [], self.env.event(), self.env.now, self.seq, c['priority'], q, (node, c['rule']))
        q.add(w, self.env.now)
        ts.waiting.append(w)
        self._log(e, 'request', node.id)
        self._allocate_transporter(ts)
        yield w.event
        return self._next(node, 'out')

    def _pick_unit(self, ts: TransporterState, rule: str, station: str, node: NodeSpec) -> TransporterUnit:
        idle = [u for u in ts.units if not u.busy]
        if rule == 'Random':
            return idle[int(self.rng.integers(len(idle)))]
        if rule == 'Preferred Order':
            return idle[0]
        if rule in ('Smallest Distance', 'Largest Distance'):
            sign = 1 if rule == 'Smallest Distance' else -1
            return min(idle, key=lambda u: (sign * self._distance(ts, u.location, station, node), u.index))
        n = len(ts.units)   # Cyclical
        for k in range(1, n + 1):
            u = ts.units[(ts.last_index + k) % n]
            if not u.busy:
                return u
        return idle[0]

    def _allocate_transporter(self, ts: TransporterState) -> None:
        while ts.waiting and any(not u.busy for u in ts.units):
            w = min(ts.waiting, key=lambda x: (x.priority, x.enter_time, x.seq))
            ts.waiting.remove(w)
            node, rule = w.group
            e = w.entity
            unit = self._pick_unit(ts, rule, e.station, node)
            unit.busy = True
            ts.last_index = unit.index
            ts.busy.add(self.env.now, 1)
            self._accrue(e, 'Wait', w.queue.remove(w, self.env.now))
            e.unit = unit
            self.env.process(self._move_empty(ts, unit, w, node))

    def _move_empty(self, ts: TransporterState, unit: TransporterUnit, w: Waiter, node: NodeSpec) -> Generator:
        e = w.entity
        t = self._distance(ts, unit.location, e.station, node) / ts.spec.velocity
        if unit.location != e.station:
            self._log_system('vehicle', transporter=ts.spec.name, unit=unit.index + 1,
                             frm=self._station_label(unit.location), to=self._station_label(e.station), duration=t)
        if t > 0:
            yield self.env.timeout(t)
        self._accrue(e, 'Wait', t)
        unit.location = e.station
        self._log(e, 'allocate', node.id, transporter=ts.spec.name, unit=unit.index + 1)
        w.event.succeed()

    def _transport(self, e: Entity, node: NodeSpec) -> Generator:
        ts = self.transporters[node.c['transporter']]
        unit = e.unit
        if unit is None or unit.owner is not ts:
            raise SimulationError(f"'{node.name}': the entity has no '{ts.spec.name}' transporter. Use a Request "
                                  f"module first.", node.id)
        start = self._need_station(e, node)
        dest = self._destination(e, node)
        t = self._distance(ts, start, dest, node) / ts.spec.velocity
        self._log(e, 'transport', node.id, frm=self._station_label(start), to=self.cm.station_names.get(dest, dest), duration=t)
        self._log_system('vehicle', transporter=ts.spec.name, unit=unit.index + 1, frm=self._station_label(start),
                         to=self._station_label(dest), duration=t, loaded=f'e{e.serial}')
        if t > 0:
            yield self.env.timeout(t)
        self._accrue(e, 'Transfer', t)
        unit.location = dest
        e.station = dest
        return self._station_node(dest, node)

    def _free(self, e: Entity, node: NodeSpec) -> None:
        ts = self.transporters[node.c['transporter']]
        unit = e.unit
        if unit is None or unit.owner is not ts:
            raise SimulationError(f"'{node.name}': the entity has no '{ts.spec.name}' transporter to free.", node.id)
        if e.station is not None:
            unit.location = e.station
        unit.busy = False
        e.unit = None
        ts.busy.add(self.env.now, -1)
        self._log(e, 'free', node.id)
        self._allocate_transporter(ts)

    # ----- conveyors ---------------------------------------------------------------------
    def _kick(self, cs: ConveyorState) -> None:
        if cs.kick is not None and not cs.kick.triggered:
            cs.kick.succeed()

    def _access(self, e: Entity, node: NodeSpec) -> Generator:
        c = node.c
        cs = self.conveyors[c['conveyor']]
        st = self._need_station(e, node)
        if st not in cs.spec.station_cells:
            raise SimulationError(f"'{node.name}': station '{self.cm.station_names.get(st, st)}' is not on conveyor "
                                  f"'{cs.spec.name}'.", node.id)
        if e.slot is not None:
            raise SimulationError(f"'{node.name}': the entity is already on a conveyor.", node.id)
        size = self._eval(c['cells'], e, node, '# of Cells')
        if size < 1 or size != int(size) or size > cs.spec.cells:
            raise SimulationError(f"'{node.name}': # of Cells must be a whole number between 1 and {cs.spec.cells}.", node.id)
        q = self.queues[c['queue'].key]
        self.seq += 1
        w = Waiter(e, [], self.env.event(), self.env.now, self.seq, 0.0, q, int(size))
        q.add(w, self.env.now)
        cs.waiting.append(w)
        self._try_access(cs)
        yield w.event
        return self._next(node, 'out')

    def _try_access(self, cs: ConveyorState) -> None:
        for w in list(cs.waiting):
            size = w.group
            p = cs.spec.station_cells[w.entity.station]
            front = p if cs.spec.loop else max(p, size - 1)
            cells = cs.cells_of(front, size)
            if any(cell in cs.occ for cell in cells):
                continue
            slot = ConveyorSlot(w.entity, cs, front, size)
            slot.start = self.env.now
            for cell in cells:
                cs.occ[cell] = slot
            cs.slots.append(slot)
            cs.cells.update(self.env.now, len(cs.occ))
            cs.waiting.remove(w)
            self._accrue(w.entity, 'Wait', w.queue.remove(w, self.env.now))
            w.entity.slot = slot
            w.event.succeed()

    def _convey(self, e: Entity, node: NodeSpec) -> Generator:
        cs = self.conveyors[node.c['conveyor']]
        slot = e.slot
        if slot is None or slot.conveyor is not cs:
            raise SimulationError(f"'{node.name}': the entity is not on conveyor '{cs.spec.name}'. Use an Access "
                                  f"module first.", node.id)
        dest = self._destination(e, node)
        if dest not in cs.spec.station_cells:
            raise SimulationError(f"'{node.name}': station '{self.cm.station_names.get(dest, dest)}' is not on "
                                  f"conveyor '{cs.spec.name}'.", node.id)
        target = cs.spec.station_cells[dest]
        if not cs.spec.loop and target < slot.front:
            raise SimulationError(f"'{node.name}': conveyor '{cs.spec.name}' cannot move backwards to "
                                  f"'{self.cm.station_names.get(dest, dest)}'.", node.id)
        self._log(e, 'convey', node.id, frm=self._station_label(e.station), conveyor=cs.spec.name,
                  to=self.cm.station_names.get(dest, dest))
        start = self.env.now
        if slot.front != target:
            slot.moving, slot.dest, slot.event = True, dest, self.env.event()
            self._kick(cs)
            yield slot.event
        self._accrue(e, 'Transfer', self.env.now - start)
        e.station = dest
        return self._station_node(dest, node)

    def _exit_conveyor(self, e: Entity, node: NodeSpec) -> None:
        cs = self.conveyors[node.c['conveyor']]
        slot = e.slot
        if slot is None or slot.conveyor is not cs:
            raise SimulationError(f"'{node.name}': the entity is not on conveyor '{cs.spec.name}'.", node.id)
        for cell in cs.cells_of(slot.front, slot.size):
            if cs.occ.get(cell) is slot:
                del cs.occ[cell]
                cs.exit_freed[cell] = self.env.now
        cs.slots.remove(slot)
        e.slot = None
        cs.cells.update(self.env.now, len(cs.occ))
        self._log(e, 'exit', node.id)
        self._try_access(cs)
        self._kick(cs)

    def _can_move(self, cs: ConveyorState) -> bool:
        if not cs.active or not any(s.moving for s in cs.slots):
            return False
        # A non-accumulating conveyor stops while any entity on it is not moving.
        return cs.spec.accumulating or all(s.moving for s in cs.slots)

    def _conveyor_motor(self, cs: ConveyorState) -> Generator:
        while True:
            if not self._can_move(cs):
                cs.kick = self.env.event()
                yield cs.kick
                cs.kick = None
                continue
            yield self.env.timeout(cs.spec.tick)
            # An entity that got on at this instant conveys at the same instant (Access then
            # Convey); let those zero-time steps finish before deciding whether the belt moves.
            settle = 0
            while not self._can_move(cs) and settle < 10 and any(
                    not s.moving and s.start == self.env.now for s in cs.slots):
                yield self.env.timeout(0)
                settle += 1
            if self._can_move(cs):
                self._advance(cs)

    def _advance(self, cs: ConveyorState) -> None:
        # One step covers the interval (now - tick, now]: an entity placed on the belt at `now`
        # starts moving with the next step, and a cell freed by an Exit at `now` was still
        # occupied during this step.
        now = self.env.now
        movers = {s for s in cs.slots if s.moving and s.start < now}
        if cs.spec.accumulating:
            changed = True
            while changed:
                changed = False
                for s in list(movers):
                    nxt = cs.next_cell(s.front)
                    ahead = cs.occ.get(nxt)
                    blocked = (ahead is not None and ahead is not s and ahead not in movers) or cs.exit_freed.get(nxt) == now
                    if blocked:
                        movers.discard(s)
                        changed = True
        for s in movers:
            if not cs.spec.loop and s.front + 1 > cs.spec.cells:
                raise SimulationError(f"An entity ran off the end of conveyor '{cs.spec.name}'.")
        for s in movers:
            for cell in cs.cells_of(s.front, s.size):
                if cs.occ.get(cell) is s:
                    del cs.occ[cell]
        for s in movers:
            s.front = cs.next_cell(s.front)
            for cell in cs.cells_of(s.front, s.size):
                cs.occ[cell] = s
        for s in movers:
            if s.front == cs.spec.station_cells[s.dest]:
                s.moving = False
                s.event.succeed()
        self._try_access(cs)

    # ----- ReadWrite -------------------------------------------------------------------
    def _read(self, e: Entity, node: NodeSpec) -> tuple[Optional[Entity], Optional[str]]:
        c = node.c
        f = self.cm.files[c['file']]
        pos = self.file_pos[c['file']]
        if pos >= len(f.records):
            if f.end_of_file == 'Rewind' and f.records:
                pos = 0
            elif f.end_of_file == 'Dispose':
                self._log(e, 'dispose', node.id)
                self._leave_wip(e)
                return None, None
            elif f.end_of_file == 'Ignore':
                return e, self._next(node, 'out')
            else:
                raise SimulationError(f"'{node.name}': end of file '{f.name}' reached.", node.id)
        record = f.records[pos]
        self.file_pos[c['file']] = pos + 1
        for i, target in enumerate(c['targets']):
            if i >= len(record):
                raise SimulationError(f"'{node.name}': record {pos + 1} of file '{f.name}' has only {len(record)} value(s).", node.id)
            raw = record[i]
            try:
                value = float(raw)
            except ValueError:
                const = self.cm.symbols.constants.get(raw.strip().lower())
                if const is None:
                    raise SimulationError(f"'{node.name}': record {pos + 1} value '{raw}' is not a number, station "
                                          f"or sequence name.", node.id) from None
                value = const
            self._set_target(e, target, value, node)
        self._log(e, 'read', node.id)
        return e, self._next(node, 'out')

    # ----- run --------------------------------------------------------------------------
    def run(self) -> dict[str, Any]:
        env = self.env
        cm = self.cm
        for r in self.resources.values():
            if r.spec.schedule is not None:
                env.process(self._schedule_capacity(r, r.spec.schedule))
        for cs in self.conveyors.values():
            env.process(self._conveyor_motor(cs))
        for r in self.resources.values():
            for f, rule in r.spec.failures:
                env.process(self._failure(r, f, rule))
        if cm.run.warmup > 0:
            env.process(self._warmup())
        for node in cm.nodes.values():
            if node.type == 'Create':
                env.process(self._create(node))

        end = cm.run.length
        steps = 0
        watch = self.log_events and bool(cm.watchers)
        watch_last: dict[str, float] = {}

        def record_watch() -> None:
            for key, nid, name, expr in cm.watchers:
                try:
                    v = expr(self, None)
                except ExpressionError as e:
                    raise SimulationError(f"'{name}': {e} (animation objects can show variables, NQ, NR, NC, TNOW "
                                          f"... but not entity attributes)", nid) from None
                if math.isnan(v) or watch_last.get(key) == v:
                    continue
                watch_last[key] = v
                self._emit({'time': round(env.now, 9), 'entityId': '', 'action': 'watch',
                            'moduleId': nid, 'data': {'key': key, 'v': v}})

        if self.log_events:
            for r in self.resources.values():        # named states (StateSet) shown by the animation
                if r.spec.state_set is not None:
                    r.on_state = self._log_state
                    self._log_state(r, r.state, r.state_kind)
            for ts in self.transporters.values():   # where each transporter unit starts
                for u in ts.units:
                    self._log_system('vehicle', transporter=ts.spec.name, unit=u.index + 1,
                                     frm=self._station_label(u.location), to=self._station_label(u.location), duration=0)
        if watch:
            record_watch()
        while True:
            if self.stop_time is not None:
                break
            if self.stop_when_log_full and self.events_truncated:
                break   # a page of the animation log is complete (the results are not used)
            nxt = env.peek()
            if nxt == math.inf or nxt > end:
                break
            try:
                env.step()
            except SimulationError as e:
                # SimPy re-creates exceptions raised inside processes from their
                # args only; the original (with module_id) is the __cause__.
                original = e.__cause__ if isinstance(e.__cause__, SimulationError) else e
                raise original from None
            steps += 1
            if watch:
                record_watch()
            if steps % 2000 == 0:
                if self.deadline is not None and time.monotonic() > self.deadline:
                    raise SimulationLimitError(
                        'The run took too long and was stopped. Reduce the replication length or the number of replications.')
                if steps >= self.max_steps:
                    raise SimulationLimitError(
                        f'The run exceeded {self.max_steps:,} events and was stopped. Reduce the replication length.')
        if self.stop_time is not None:
            end_time = self.stop_time
        elif math.isinf(end):
            end_time = env.now
        else:
            end_time = end
        return self._results(end_time)

    def _results(self, t: float) -> dict[str, Any]:
        cm = self.cm
        out: dict[str, Any] = {'replication': self.index, 'endTime': t,
                               'system': {}, 'entities': {}, 'processes': {}, 'queues': {}, 'resources': {},
                               'tallies': {}, 'counters': {}, 'variables': {}, 'frequencies': {}}
        for name, st in self.entity_stats.items():
            if st.number_in.value == 0 and st.number_out.value == 0 and st.wip.maximum == 0 and st.wip.value == 0:
                continue
            out['entities'][name] = {
                'VATime': _tally_mean(st.va), 'NVATime': _tally_mean(st.nva), 'WaitTime': _tally_mean(st.wait),
                'TransferTime': _tally_mean(st.transfer), 'OtherTime': _tally_mean(st.other),
                'TotalTime': _tally_mean(st.total),
                'NumberIn': st.number_in.value, 'NumberOut': st.number_out.value, 'WIP': st.wip.mean(t),
            }
        out['system']['System'] = {
            'NumberOut': sum(st.number_out.value for st in self.entity_stats.values()),
        }
        costing = cm.costing
        if costing:
            for name, st in self.entity_stats.items():
                if name in out['entities']:
                    for i, key in enumerate((*COST_KEYS, 'TotalCost')):
                        out['entities'][name][key] = _tally_mean(st.costs[i])
        for nid, ps in self.process_stats.items():
            out['processes'][cm.nodes[nid].name] = {
                'VATimePerEntity': _tally_mean(ps.va), 'NVATimePerEntity': _tally_mean(ps.nva),
                'WaitTimePerEntity': _tally_mean(ps.wait), 'TransferTimePerEntity': _tally_mean(ps.transfer),
                'OtherTimePerEntity': _tally_mean(ps.other), 'TotalTimePerEntity': _tally_mean(ps.total),
                'NumberIn': ps.number_in.value, 'NumberOut': ps.number_out.value,
            }
        for q in self.queues.values():
            out['queues'][q.spec.name] = {
                'WaitingTime': _tally_mean(q.waiting), 'NumberWaiting': q.length.mean(t),
                'MaxNumberWaiting': q.length.maximum, 'MaxWaitingTime': q.waiting.maximum if q.waiting.n else None,
            }
        for r in self.resources.values():
            infinite = math.isinf(r.capacity) and r.spec.schedule is None
            sched = r.tp_sched.mean(t)
            busy = r.tp_busy.mean(t)
            out['resources'][r.spec.name] = {
                'InstantaneousUtilization': None if infinite else r.tp_util.mean(t),
                'NumberBusy': busy,
                'NumberScheduled': None if infinite else sched,
                'ScheduledUtilization': None if infinite else (busy / sched if sched > 0 else 0.0),
                'TotalNumberSeized': r.seized.value,
            }
            if r.spec.failures:
                out['resources'][r.spec.name]['FractionFailed'] = r.tp_failed.mean(t)
            # Arena Frequencies: share of time, occurrences and average time in each state.
            for state, stats in r.state_report(t, r.tp_busy.start_time).items():
                out['frequencies'][f'{r.spec.name}: {state}'] = stats
            if costing:
                hours = max(0.0, t - r.tp_busy.start_time) * self.hours
                busy_cost = busy * hours * r.spec.busy_cost
                idle_cost = 0.0 if infinite else max(0.0, sched - busy) * hours * r.spec.idle_cost
                use_cost = r.seized.value * r.spec.use_cost
                out['resources'][r.spec.name].update({
                    'BusyCost': busy_cost, 'IdleCost': idle_cost, 'UsageCost': use_cost,
                    'TotalCost': busy_cost + idle_cost + use_cost,
                })
        if costing:
            resource_cost = sum(v['TotalCost'] for v in out['resources'].values())
            out['system']['System'].update({
                'TotalCost': self.sys_holding + resource_cost,
                'EntityCost': self.sys_holding,
                'ResourceCost': resource_cost,
                **{key: self.sys_cost[i] for i, key in enumerate(COST_KEYS)},
            })
        for key, tally in self.tallies.items():
            out['tallies'][self.tally_names.get(key, key)] = {
                'Average': _tally_mean(tally), 'Minimum': tally.minimum if tally.n else None,
                'Maximum': tally.maximum if tally.n else None, 'Observations': tally.n,
            }
        for key, counter in self.counters.items():
            out['counters'][self.counter_names.get(key, key)] = {'Value': counter.value}
        out['transporters'] = {}
        for ts in self.transporters.values():
            busy = ts.busy.mean(t)
            out['transporters'][ts.spec.name] = {'NumberBusy': busy, 'Utilization': busy / ts.spec.units}
        out['conveyors'] = {}
        for cs in self.conveyors.values():
            occ = cs.cells.mean(t)
            out['conveyors'][cs.spec.name] = {'CellsOccupied': occ, 'Utilization': occ / cs.spec.cells}
        frequencies: dict[str, dict[float, float]] = {}
        for key, tp in self.variable_stats.items():
            freq = dict(self.variable_freq[key])
            if t > tp.last_time:
                freq[tp.value] = freq.get(tp.value, 0.0) + (t - tp.last_time)
            name = cm.variables[key].name
            frequencies[name] = freq
            out['variables'][name] = {'Average': tp.mean(t), 'Minimum': tp.minimum, 'Maximum': tp.maximum,
                                      'FinalValue': tp.value}
        # Raw data for histograms (removed from the per-replication output by the runner).
        out['_raw'] = {
            'tallies': {self.tally_names.get(k, k): list(v) for k, v in self.tally_obs.items()},
            'frequencies': frequencies,
        }
        return out


SYSTEM_ATTRIBUTES = {'entity.station', 'entity.sequence', 'entity.jobstep'}

GENERATOR_MODULES = {
    'Process': Replication._process,
    'Seize': Replication._process,
    'Delay': Replication._process,
    'Release': Replication._process,
    'Hold': Replication._hold,
    'Route': Replication._route,
    'Request': Replication._request,
    'Transport': Replication._transport,
    'Access': Replication._access,
    'Convey': Replication._convey,
}


class SimulationEngine:
    """Backwards-compatible wrapper: compile + run one replication."""

    def __init__(self, model: dict[str, Any], seed: int = 12345):
        from .model import ModelError, compile_model
        cm, errors, _ = compile_model(model)
        if cm is None:
            raise ModelError(errors)
        self.cm = cm
        self.seed = seed
        self.events: list[dict[str, Any]] = []

    def run(self, replication: int = 1) -> dict[str, Any]:
        rep = Replication(self.cm, np.random.default_rng(self.seed), replication, log_events=True)
        result = rep.run()
        self.events = rep.events
        return result

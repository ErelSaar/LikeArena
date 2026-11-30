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
from .model import CompiledModel, NodeSpec, QueueSpec, ResourceSpec, ScheduleSpec
from .statistics import Counter, Tally, TimePersistent

MAX_EVENTS_LOGGED = 20_000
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
                 'transfer', 'other', 'held', 'members')

    def __init__(self, serial: int, etype: str, create_time: float):
        self.serial = serial
        self.type = etype
        self.create_time = create_time
        self.attrs: dict[str, float] = {}
        self.picture = ''
        self.va = self.nva = self.wait = self.transfer = self.other = 0.0
        self.held: dict[str, float] = {}
        self.members: Optional[list['Entity']] = None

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


class Waiter:
    __slots__ = ('entity', 'needs', 'event', 'enter_time', 'seq', 'priority', 'queue', 'group')

    def __init__(self, entity: Entity, needs: list[tuple['ResourceState', float]], event: Optional[simpy.Event],
                 enter_time: float, seq: int, priority: float, queue: 'QueueState', group: Any = None):
        self.entity = entity
        self.needs = needs
        self.event = event
        self.enter_time = enter_time
        self.seq = seq
        self.priority = priority
        self.queue = queue
        self.group = group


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
        self.capacity = spec.capacity
        self.busy = 0.0
        self.tp_busy = TimePersistent(now, 0)
        self.tp_sched = TimePersistent(now, 0 if math.isinf(self.capacity) else self.capacity)
        self.tp_util = TimePersistent(now, 0)
        self.seized = Counter()
        self.queues: list[QueueState] = []

    def free(self) -> float:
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

    def set_capacity(self, now: float, cap: float) -> None:
        self.capacity = cap
        self.tp_sched.update(now, cap)
        self.tp_util.update(now, self._util())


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
        self.number_in = Counter()
        self.number_out = Counter()
        self.wip = TimePersistent(now, 0)

    def clear(self, now: float) -> None:
        for t in (self.va, self.nva, self.wait, self.transfer, self.other, self.total):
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


def _tally_mean(t: Tally) -> Optional[float]:
    return t.mean() if t.n else None


# ---------------------------------------------------------------------------
# One replication
# ---------------------------------------------------------------------------

class Replication:
    """Runs one replication. Also the EvalContext for compiled expressions."""

    def __init__(self, cm: CompiledModel, rng: np.random.Generator, index: int,
                 log_events: bool = False, deadline: Optional[float] = None,
                 max_steps: int = DEFAULT_MAX_STEPS):
        self.cm = cm
        self.rng = rng
        self.index = index
        self.env = simpy.Environment()
        self.deadline = deadline
        self.max_steps = max_steps
        self.log_events = log_events
        self.events: list[dict[str, Any]] = []
        self.events_truncated = False
        self.warnings: set[str] = set()
        self.serial = 0
        self.seq = 0
        self.stop_time: Optional[float] = None

        now = 0.0
        self.resources = {k: ResourceState(r, now) for k, r in cm.resources.items()}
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

    def _log(self, entity: Entity, action: str, module_id: str, **data: Any) -> None:
        if not self.log_events:
            return
        if len(self.events) >= MAX_EVENTS_LOGGED:
            self.events_truncated = True
            return
        ev = {'time': round(self.env.now, 9), 'entityId': f'e{entity.serial}', 'action': action, 'moduleId': module_id}
        if data:
            ev['data'] = data
        self.events.append(ev)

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

    # ----- statistics reset at warm-up ------------------------------------------
    def _warmup(self) -> Generator:
        yield self.env.timeout(self.cm.run.warmup)
        now = self.env.now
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
            r.seized.clear()
        for c in self.counters.values():
            c.clear()
        for t in self.tallies.values():
            t.clear()
        self.tally_obs.clear()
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
                    w.entity.wait += waited
                    for r, qty in w.needs:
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
        self._try_allocate()

    def _schedule_capacity(self, res: ResourceState, sch: ScheduleSpec) -> Generator:
        while True:
            value, next_change = sch.value_at(self.env.now)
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
                self._log(e, 'create', node.id)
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
            node = self.cm.nodes[node_id]
            if node.type == 'Process':
                node_id = yield from self._process(entity, node)
            else:
                entity, node_id = self._instant(entity, node)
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
            return None, None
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
        ps = self.process_stats[node.id]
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
            w = Waiter(e, needs, env.event(), env.now, self.seq, prio, q)
            q.add(w, env.now)
            self._log(e, 'queue', node.id)
            self._try_allocate()
            waited = yield w.event
            self._log(e, 'seize', node.id)

        delay = 0.0
        if c['delay_enabled']:
            delay = self._eval_dist(c['delay'], e, node, 'Delay') * c['delay_factor']
            if delay > 0:
                self._log(e, 'delay', node.id, duration=delay)
                yield env.timeout(delay)
            e.add_time(c['allocation'], delay)

        if c['release']:
            for r, qty in needs:
                self._release(e, r, qty, node)
            self._log(e, 'release', node.id)

        alloc = c['allocation']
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
            if kind == 'attribute':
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
        self._log(e, 'assign', node.id)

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
            mw.entity.wait += q.remove(mw, now)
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
            rep.attrs = dict(source.attrs)
        if crit in ('Sum', 'Product'):
            keys = set().union(*(m.attrs.keys() for m in members))
            for k in keys:
                vals = [m.attrs.get(k, 0.0) for m in members]
                rep.attrs[k] = float(sum(vals)) if crit == 'Sum' else float(math.prod(vals))
        self._log(rep, 'batch', node.id, members=[f'e{m.serial}' for m in members])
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
                if not c['retain']:
                    m.attrs = dict(e.attrs)
                self._etype(m.type).wip.add(self.env.now, 1)
                self._log(m, 'split', node.id)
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
            self._log(d, 'duplicate', node.id, original=f'e{e.serial}')
            self.env.process(self._flow(d, dup_target))
        return e, self._next(node, 'original')

    # ----- run --------------------------------------------------------------------------
    def run(self) -> dict[str, Any]:
        env = self.env
        cm = self.cm
        for r in self.resources.values():
            if r.spec.schedule is not None:
                env.process(self._schedule_capacity(r, r.spec.schedule))
        if cm.run.warmup > 0:
            env.process(self._warmup())
        for node in cm.nodes.values():
            if node.type == 'Create':
                env.process(self._create(node))

        end = cm.run.length
        steps = 0
        while True:
            if self.stop_time is not None:
                break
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
                               'tallies': {}, 'counters': {}, 'variables': {}}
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
        for key, tally in self.tallies.items():
            out['tallies'][self.tally_names.get(key, key)] = {
                'Average': _tally_mean(tally), 'Minimum': tally.minimum if tally.n else None,
                'Maximum': tally.maximum if tally.n else None, 'Observations': tally.n,
            }
        for key, counter in self.counters.items():
            out['counters'][self.counter_names.get(key, key)] = {'Value': counter.value}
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

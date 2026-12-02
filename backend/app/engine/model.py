"""
Model compilation and validation ("Check Model").

``compile_model`` turns the JSON model into typed, pre-compiled specs used by
the engine, and collects every problem it finds with the module it belongs to
(so the editor can locate it). Errors stop the run; warnings do not.
"""
from __future__ import annotations

import math
import re
from dataclasses import dataclass, field
from typing import Any, Optional

from .distributions import CompiledDistribution, compile_distribution, time_unit_factor, TIME_UNITS
from .expressions import CompiledExpression, ExpressionError, SymbolTable, compile_expression

MAX_REPLICATIONS = 1000


@dataclass
class Issue:
    message: str
    moduleId: Optional[str] = None
    severity: str = 'error'

    def to_dict(self) -> dict[str, Any]:
        return {'message': self.message, 'moduleId': self.moduleId, 'severity': self.severity}


class ModelError(Exception):
    def __init__(self, issues: list[Issue]):
        self.issues = issues
        super().__init__('; '.join(i.message for i in issues))


# --- Specs --------------------------------------------------------------------

@dataclass
class ScheduleSpec:
    name: str
    type: str
    segments: list[tuple[float, float]]   # (value, duration in base units)

    @property
    def cycle(self) -> float:
        return sum(d for _, d in self.segments)

    def value_at(self, t: float) -> tuple[float, float]:
        """Value at time t and the time at which the value next changes."""
        cycle = self.cycle
        k = math.floor(t / cycle)
        offset = t - k * cycle
        acc = 0.0
        for v, d in self.segments:
            if offset < acc + d:
                return v, k * cycle + acc + d
            acc += d
        return self.segments[0][0], (k + 1) * cycle + self.segments[0][1]


@dataclass
class FailureSpec:
    name: str
    kind: str                                  # 'Count' | 'Time'
    count: Optional[CompiledExpression]        # uses between failures (Count)
    up: Optional[CompiledExpression]           # time between failures (Time)
    up_factor: float
    down: CompiledExpression                   # repair time
    down_factor: float


@dataclass
class ResourceSpec:
    name: str
    key: str
    kind: str                     # 'Fixed Capacity' | 'Based on Schedule' | 'Infinite Capacity'
    capacity: float               # math.inf for infinite
    schedule: Optional[ScheduleSpec] = None
    failures: list[tuple[FailureSpec, str]] = field(default_factory=list)   # (failure, rule Ignore | Wait)
    busy_cost: float = 0.0        # Busy / Hour (per unit)
    idle_cost: float = 0.0        # Idle / Hour (per unit)
    use_cost: float = 0.0         # Per Use (each seize)
    # StateSet: (state name, autostate) with autostate '', 'idle', 'busy', 'failed', 'inactive' or a
    # failure name (lower case). None: the four automatic states only.
    state_set: Optional[list[tuple[str, str]]] = None


@dataclass
class QueueSpec:
    name: str
    key: str
    discipline: str = 'FIFO'
    attribute: Optional[str] = None


@dataclass
class VariableSpec:
    name: str
    rows: int
    cols: int
    initial: list[float]          # row by row; missing elements are 0
    report: bool = False          # Arena "Report Statistics": time-persistent statistics


@dataclass
class NodeSpec:
    id: str
    type: str
    name: str
    exits: dict[str, str] = field(default_factory=dict)
    c: dict[str, Any] = field(default_factory=dict)   # compiled, type-specific fields


@dataclass
class RunSpec:
    replications: int
    length: float           # base units; math.inf = no time limit
    warmup: float
    base_unit: str
    hours_per_day: float
    seed: int
    terminate: Optional[CompiledExpression]


@dataclass
class SequenceStep:
    station: str                                   # station key
    assignments: list[tuple[str, str, list[CompiledExpression], CompiledExpression]]


@dataclass
class SequenceSpec:
    name: str
    number: int
    steps: list[SequenceStep]


@dataclass
class TransporterSpec:
    name: str
    key: str
    units: int
    velocity: float                                # distance units per base time unit
    distances: dict[tuple[str, str], float]        # (from station key, to station key) -> distance
    initial: str                                   # station key


@dataclass
class ConveyorSpec:
    name: str
    key: str
    cells: int
    loop: bool
    station_cells: dict[str, int]                  # station key -> cell index
    tick: float                                    # base time to move one cell
    accumulating: bool
    active: bool


@dataclass
class FileSpec:
    name: str
    key: str
    records: list[list[str]]
    end_of_file: str                               # Dispose | Rewind | Error | Ignore


@dataclass
class CompiledModel:
    nodes: dict[str, NodeSpec]
    run: RunSpec
    symbols: SymbolTable
    resources: dict[str, ResourceSpec]
    queues: dict[str, QueueSpec]
    schedules: dict[str, ScheduleSpec]
    variables: dict[str, VariableSpec]
    entity_types: list[str]
    warnings: list[Issue]
    watchers: list[tuple[str, str, str, CompiledExpression]] = field(default_factory=list)
    stations: dict[str, str] = field(default_factory=dict)          # station key -> Station node id
    station_names: dict[str, str] = field(default_factory=dict)     # station key -> display name
    station_numbers: dict[str, int] = field(default_factory=dict)   # station key -> number (1-based)
    sequences: dict[int, SequenceSpec] = field(default_factory=dict)
    transporters: dict[str, TransporterSpec] = field(default_factory=dict)
    conveyors: dict[str, ConveyorSpec] = field(default_factory=dict)
    files: dict[str, FileSpec] = field(default_factory=dict)
    holding_costs: dict[str, float] = field(default_factory=dict)   # entity type (lower case) -> Holding Cost / Hour
    initial_pictures: dict[str, str] = field(default_factory=dict)  # entity type (lower case) -> Initial Picture
    hours_per_base_unit: float = 1.0

    @property
    def costing(self) -> bool:
        """True when any cost rate is set; cost statistics are reported only then."""
        return any(self.holding_costs.values()) or any(
            r.busy_cost or r.idle_cost or r.use_cost for r in self.resources.values())


# --- Helpers --------------------------------------------------------------------

AUTO_STATES = ('idle', 'busy', 'failed', 'inactive')   # Arena autostates of a StateSet
PRIORITY_NAMES = {'high(1)': 1.0, 'medium(2)': 2.0, 'low(3)': 3.0, 'high': 1.0, 'medium': 2.0, 'low': 3.0}

EXIT_LABEL = {'out': 'exit', 'true': 'True exit', 'false': 'False exit',
              'original': 'Original exit', 'duplicate': 'Duplicate exit', 'else': 'Else exit',
              **{f'out{i}': f'exit {i}' for i in range(1, 6)}}


def decide_exits(cfg: dict[str, Any]) -> list[str]:
    dtype = cfg.get('type', '2-Way by Chance')
    if dtype.startswith('2-Way'):
        return ['true', 'false']
    return [f'cond{i}' for i in range(len(cfg.get('outputs') or []))] + ['else']


TRANSFER_OUT = ('Route', 'Transport', 'Convey')   # the entity leaves by moving to a station, not by a connection


def required_exits(node_type: str, cfg: dict[str, Any]) -> list[str]:
    if node_type == 'Dispose' or node_type in TRANSFER_OUT:
        return []
    if node_type == 'Decide':
        return decide_exits(cfg)
    if node_type == 'Separate':
        if cfg.get('type') == 'Split Existing Batch':
            return ['original']
        return ['original', 'duplicate']
    if node_type == 'Match':
        return [f'out{i + 1}' for i in range(match_count(cfg))]
    return ['out']


def match_count(cfg: dict[str, Any]) -> int:
    try:
        return min(5, max(2, int(cfg.get('numberToMatch') or 2)))
    except (TypeError, ValueError):
        return 2


def _f(value: Any, what: str) -> float:
    try:
        v = float(value)
    except (TypeError, ValueError):
        raise ExpressionError(f'{what} must be a number, got {value!r}') from None
    if math.isnan(v) or math.isinf(v):
        raise ExpressionError(f'{what} must be a finite number')
    return v


def build_symbols(model: dict[str, Any]) -> SymbolTable:
    dm = model.get('dataModules') or {}
    sym = SymbolTable()
    for v in dm.get('variables') or []:
        name = str(v.get('name', '')).strip().lower()
        if name:
            rows = int(v.get('rows') or 0) if str(v.get('rows') or '').strip() else 0
            cols = int(v.get('columns') or 0) if str(v.get('columns') or '').strip() else 0
            if rows <= 1 and cols <= 1:
                rows = cols = 0
            sym.variables[name] = (rows, cols if rows else 0)
    for r in dm.get('resources') or []:
        if r.get('name'):
            sym.resources.add(str(r['name']).strip().lower())
    for q in dm.get('queues') or []:
        if q.get('name'):
            sym.queues.add(str(q['name']).strip().lower())
        if q.get('attributeName'):
            sym.attributes.add(str(q['attributeName']).strip().lower())
    for n in model.get('nodes') or []:
        cfg = n.get('config') or {}
        name = str(cfg.get('name', '')).strip()
        t = n.get('type')
        if t in ('Process', 'Batch') and name:
            sym.queues.add(f'{name}.queue'.lower())
        if t == 'Assign':
            for a in cfg.get('assignments') or []:
                if a.get('type') in ('Attribute', 'Other') and a.get('attributeName'):
                    target = str(a['attributeName']).strip().lower()
                    if target not in sym.variables:
                        sym.attributes.add(target)
        if t == 'Record':
            if cfg.get('type') == 'Time Interval' and cfg.get('attribute'):
                sym.attributes.add(str(cfg['attribute']).strip().lower())
            if (cfg.get('type') or 'Count') == 'Count':
                sym.counters.add(str(cfg.get('counterName') or name).strip().lower())
        if t == 'Batch' and cfg.get('rule') == 'By Attribute' and cfg.get('attributeName'):
            sym.attributes.add(str(cfg['attributeName']).strip().lower())
        if t in ('Request', 'Access', 'Hold', 'Seize') and name:
            sym.queues.add(f'{name}.queue'.lower())
        if t == 'Match' and name:
            for i in range(match_count(cfg)):
                sym.queues.add(f'{name}.queue{i + 1}'.lower())
        if t == 'ReadWrite':
            for a in cfg.get('assignments') or []:
                _add_target(sym, a.get('target'))
    # Station names evaluate to their number (order of Station modules), sequence names to
    # their row number in the Sequence spreadsheet.
    station_keys: list[str] = []
    for n in model.get('nodes') or []:
        if n.get('type') == 'Station':
            st = station_name(n.get('config') or {}).lower()
            if st and st not in station_keys:
                station_keys.append(st)
    for i, st in enumerate(station_keys):
        sym.constants[st] = float(i + 1)
    for i, seq in enumerate(dm.get('sequences') or []):
        nm = str(seq.get('name', '')).strip().lower()
        if nm:
            sym.constants.setdefault(nm, float(i + 1))
        for step in seq.get('steps') or []:
            for tgt, _ in _split_assignments(step.get('assignments')):
                _add_target(sym, tgt)
    return sym


def station_name(cfg: dict[str, Any]) -> str:
    return str(cfg.get('stationName') or cfg.get('name') or '').strip()


def _add_target(sym: SymbolTable, target: Any) -> None:
    t = str(target or '').strip()
    if not t:
        return
    base = re.sub(r'\s*\(.*\)$', '', t).strip().lower()
    if base not in sym.variables and base not in ('entity.station', 'entity.sequence', 'entity.jobstep'):
        sym.attributes.add(base)


def _split_assignments(text: Any) -> list[tuple[str, str]]:
    """'ProcTime = NORM(5, 1); Color = 2' -> [('ProcTime', 'NORM(5, 1)'), ('Color', '2')]."""
    out = []
    for part in str(text or '').split(';'):
        if not part.strip():
            continue
        if '=' not in part:
            out.append((part.strip(), ''))
            continue
        target, value = part.split('=', 1)
        out.append((target.strip(), value.strip()))
    return out


# --- Compilation ------------------------------------------------------------------

def compile_model(model: dict[str, Any]) -> tuple[Optional[CompiledModel], list[Issue], list[Issue]]:
    """Returns (compiled model or None, errors, warnings)."""
    errors: list[Issue] = []
    warnings: list[Issue] = []

    def err(msg: str, node_id: Optional[str] = None) -> None:
        errors.append(Issue(msg, node_id))

    def warn(msg: str, node_id: Optional[str] = None) -> None:
        warnings.append(Issue(msg, node_id, 'warning'))

    if not isinstance(model, dict):
        return None, [Issue('The model is not a JSON object.')], []

    nodes_raw = model.get('nodes') or []
    edges_raw = model.get('edges') or []
    dm = model.get('dataModules') or {}
    rs = model.get('runSetup') or {}
    symbols = build_symbols(model)

    # ---- Run setup ----
    base_unit = rs.get('baseTimeUnit') or rs.get('timeUnit') or 'Minutes'
    len_unit = rs.get('timeUnit') or base_unit
    if base_unit not in TIME_UNITS or len_unit not in TIME_UNITS:
        err(f"Run Setup: unknown time unit '{base_unit if base_unit not in TIME_UNITS else len_unit}'.")
        base_unit = len_unit = 'Minutes'
    hpd = 24.0
    try:
        hpd = _f(rs.get('hoursPerDay', 24), 'Hours per day')
        if not 0 < hpd <= 24:
            raise ExpressionError('Hours per day must be between 0 and 24')
    except ExpressionError as e:
        err(f'Run Setup: {e}')
        hpd = 24.0
    to_base = time_unit_factor(len_unit, base_unit, hpd)

    reps = 1
    try:
        reps = int(_f(rs.get('replications', 1), 'Number of replications'))
        if not 1 <= reps <= MAX_REPLICATIONS:
            raise ExpressionError(f'Number of replications must be between 1 and {MAX_REPLICATIONS}')
    except ExpressionError as e:
        err(f'Run Setup: {e}')
        reps = 1

    terminate: Optional[CompiledExpression] = None
    if rs.get('terminateByCondition'):
        try:
            terminate = compile_expression(rs.get('terminateCondition') or '', symbols)
        except ExpressionError as e:
            err(f'Run Setup: terminating condition: {e}')

    length = math.inf
    try:
        raw_len = rs.get('replicationLength', 0)
        lv = _f(raw_len if raw_len not in (None, '') else 0, 'Replication length')
        if lv > 0:
            length = lv * to_base
        elif lv < 0:
            raise ExpressionError('Replication length must be > 0, or 0 for Infinite')
        elif not rs.get('terminateByCondition'):
            warn('Run Setup: replication length is Infinite; each replication ends when no more events '
                 'remain (e.g. all entities have left). Make sure arrivals are limited (Max Arrivals).')
    except ExpressionError as e:
        err(f'Run Setup: {e}')

    warmup = 0.0
    try:
        warmup = _f(rs.get('warmupPeriod', 0) or 0, 'Warm-up period') * to_base
        if warmup < 0:
            raise ExpressionError('Warm-up period must be >= 0')
        if warmup >= length:
            raise ExpressionError('Warm-up period must be shorter than the replication length')
    except ExpressionError as e:
        err(f'Run Setup: {e}')
        warmup = 0.0

    seed = 12345
    try:
        seed = int(_f(rs.get('seed', 12345), 'Random number seed'))
        if seed < 0:
            raise ExpressionError('Random number seed must be >= 0')
    except ExpressionError as e:
        err(f'Run Setup: {e}')

    run = RunSpec(reps, length, warmup, base_unit, hpd, seed, terminate)

    def to_base_units(unit: Optional[str]) -> float:
        return time_unit_factor(unit or base_unit, base_unit, hpd)

    # ---- Schedules ----
    schedules: dict[str, ScheduleSpec] = {}
    for s in dm.get('schedules') or []:
        name = str(s.get('name', '')).strip()
        if not name:
            continue
        unit = s.get('timeUnits') or 'Hours'
        segs: list[tuple[float, float]] = []
        try:
            f = to_base_units(unit)
            for i, d in enumerate(s.get('durations') or []):
                v = _f(d.get('value'), f'row {i + 1} value')
                dur = _f(d.get('duration'), f'row {i + 1} duration')
                if v < 0 or dur < 0:
                    raise ExpressionError(f'row {i + 1}: value and duration must be >= 0')
                if dur > 0:
                    segs.append((v, dur * f))
            if not segs:
                raise ExpressionError('it has no durations')
        except (ExpressionError, ValueError) as e:
            err(f"Schedule '{name}': {e}")
            continue
        schedules[name.lower()] = ScheduleSpec(name, s.get('type') or 'Capacity', segs)

    # ---- Failures ----
    failures: dict[str, FailureSpec] = {}
    for f in dm.get('failures') or []:
        name = str(f.get('name', '')).strip()
        if not name:
            continue
        kind = f.get('type') or 'Time'
        try:
            count = up = None
            if kind == 'Count':
                count = compile_expression(f.get('count') if f.get('count') not in (None, '') else '', symbols)
            elif kind == 'Time':
                up = compile_expression(f.get('upTime') if f.get('upTime') not in (None, '') else '', symbols)
            else:
                raise ExpressionError(f"unknown type '{kind}'")
            down = compile_expression(f.get('downTime') if f.get('downTime') not in (None, '') else '', symbols)
            failures[name.lower()] = FailureSpec(name, kind, count, up, to_base_units(f.get('upTimeUnits')),
                                                 down, to_base_units(f.get('downTimeUnits')))
        except ExpressionError as e:
            err(f"Failure '{name}': {e}")

    # ---- StateSets (Arena: named resource states) ----
    state_sets: dict[str, list[tuple[str, str]]] = {}
    for ss in dm.get('stateSets') or []:
        name = str(ss.get('name', '')).strip()
        if not name:
            continue
        if name.lower() in state_sets:
            err(f"StateSet name '{name}' is used twice.")
            continue
        states: list[tuple[str, str]] = []
        for i, st in enumerate(ss.get('states') or []):
            sname = str(st.get('state') or '').strip()
            auto = str(st.get('autoState') or '').strip()
            if not sname:
                err(f"StateSet '{name}': state {i + 1} has no name.")
                continue
            if sname.lower() in [x.lower() for x, _ in states]:
                err(f"StateSet '{name}': state '{sname}' is listed twice.")
                continue
            if auto and auto.lower() not in AUTO_STATES and auto.lower() not in failures:
                err(f"StateSet '{name}': '{auto}' (state '{sname}') is neither Idle, Busy, Failed, Inactive nor a failure.")
                continue
            if auto and auto.lower() in [a for _, a in states]:
                err(f"StateSet '{name}': '{auto}' is linked to two states.")
                continue
            states.append((sname, auto.lower()))
        if not states:
            err(f"StateSet '{name}' has no states.")
        state_sets[name.lower()] = states

    # ---- Resources ----
    resources: dict[str, ResourceSpec] = {}
    for r in dm.get('resources') or []:
        name = str(r.get('name', '')).strip()
        if not name:
            continue
        key = name.lower()
        if key in resources:
            err(f"Resource name '{name}' is used twice.")
            continue
        kind = r.get('type') or 'Fixed Capacity'
        if kind == 'Infinite Capacity':
            resources[key] = ResourceSpec(name, key, kind, math.inf)
        elif kind == 'Based on Schedule':
            sname = str(r.get('scheduleName') or '').strip()
            sch = schedules.get(sname.lower())
            if not sname:
                err(f"Resource '{name}' is Based on Schedule but has no schedule name.")
            elif not sch and sname.lower() not in [str(s.get('name', '')).lower() for s in dm.get('schedules') or []]:
                err(f"Resource '{name}' uses schedule '{sname}', which does not exist.")
            elif sch and sch.type != 'Capacity':
                warn(f"Resource '{name}' uses schedule '{sname}' of type {sch.type}; Capacity was expected.")
            resources[key] = ResourceSpec(name, key, kind, 0.0, sch)
        else:
            try:
                cap = _f(r.get('capacity', 1), 'Capacity')
                if cap < 1 or cap != int(cap):
                    raise ExpressionError('Capacity must be a whole number >= 1')
            except ExpressionError as e:
                err(f"Resource '{name}': {e}")
                cap = 1
            resources[key] = ResourceSpec(name, key, 'Fixed Capacity', cap)

    for r in dm.get('resources') or []:
        rspec = resources.get(str(r.get('name', '')).strip().lower())
        if not rspec:
            continue
        for attr, key, label in (('busy_cost', 'costPerBusy', 'Busy / Hour'), ('idle_cost', 'costPerHour', 'Idle / Hour'),
                                 ('use_cost', 'costPerUse', 'Per Use')):
            raw = r.get(key)
            if raw in (None, ''):
                continue
            try:
                v = _f(raw, label)
                if v < 0:
                    raise ExpressionError(f'{label} cannot be negative')
                setattr(rspec, attr, v)
            except ExpressionError as e:
                err(f"Resource '{rspec.name}': {e}")
        for fr in r.get('failures') or []:
            fname = str(fr.get('failureName') or '').strip()
            rule = fr.get('rule') or 'Ignore'
            if fname.lower() not in failures:
                err(f"Resource '{rspec.name}': failure '{fname}' does not exist (add it in the Failure spreadsheet).")
                continue
            if rule not in ('Ignore', 'Wait'):
                err(f"Resource '{rspec.name}': failure rule '{rule}' is not supported (use Ignore or Wait).")
                continue
            if rspec.kind == 'Infinite Capacity':
                err(f"Resource '{rspec.name}': an Infinite Capacity resource cannot fail.")
                continue
            rspec.failures.append((failures[fname.lower()], rule))
        sset = str(r.get('stateSet') or '').strip()
        if sset:
            if sset.lower() not in state_sets:
                err(f"Resource '{rspec.name}': StateSet '{sset}' does not exist (add it in the StateSet spreadsheet).")
            else:
                rspec.state_set = state_sets[sset.lower()]

    # ---- Variables ----
    variables: dict[str, VariableSpec] = {}
    for v in dm.get('variables') or []:
        name = str(v.get('name', '')).strip()
        if not name:
            continue
        rows, cols = symbols.variables.get(name.lower(), (0, 0))
        size = (rows * cols if cols else rows) if rows else 1
        raw = v.get('initialValue', 0)
        parts = [p.strip() for p in str(raw).split(',')] if isinstance(raw, str) else [raw]
        values: list[float] = []
        try:
            for p in parts:
                if p in (None, ''):
                    continue
                values.append(_f(p, f"Variable '{name}' initial value"))
            if len(values) > size:
                raise ExpressionError(f"Variable '{name}' has {len(values)} initial values but only {size} element(s)")
        except ExpressionError as e:
            err(str(e))
            values = []
        values = values + [0.0] * (size - len(values)) if values else [0.0] * size
        report = bool(v.get('reportStatistics'))
        if report and rows:
            warn(f"Variable '{name}': statistics are reported for scalar variables only.")
            report = False
        variables[name.lower()] = VariableSpec(name, rows, cols, values, report)

    # ---- Queues ----
    queues: dict[str, QueueSpec] = {}
    queue_rows = {str(q.get('name', '')).strip().lower(): q for q in dm.get('queues') or [] if q.get('name')}

    def make_queue(qname: str) -> QueueSpec:
        row = queue_rows.get(qname.lower(), {})
        disc = row.get('type') or 'FIFO'
        attr = str(row.get('attributeName') or '').strip().lower() or None
        if disc in ('Lowest Attribute Value', 'Highest Attribute Value') and not attr:
            err(f"Queue '{qname}' ranks by attribute but has no attribute name.")
        if disc == 'Cyclical':
            warn(f"Queue '{qname}': Cyclical ranking is treated as FIFO.")
            disc = 'FIFO'
        spec = QueueSpec(qname, qname.lower(), disc, attr)
        queues[spec.key] = spec
        return spec

    # ---- Stations (defined by Station modules) ----
    stations: dict[str, str] = {}
    station_names: dict[str, str] = {}
    station_numbers: dict[str, int] = {}
    for n in nodes_raw:
        if n.get('type') != 'Station':
            continue
        st = station_name(n.get('config') or {})
        if not st:
            continue
        if st.lower() in stations:
            err(f"Station '{st}' is defined by more than one Station module.", str(n.get('id')))
            continue
        stations[st.lower()] = str(n.get('id'))
        station_names[st.lower()] = st
        station_numbers[st.lower()] = len(station_numbers) + 1
    number_to_station = {v: k for k, v in station_numbers.items()}

    def to_base_velocity(v: Any, unit: Any, what: str) -> float:
        vel = _f(v, what)
        if vel <= 0:
            raise ExpressionError(f'{what} must be > 0')
        # velocity per `unit` -> per base unit
        return vel / time_unit_factor(unit or base_unit, base_unit, hpd)

    # ---- Sequences ----
    sequences: dict[int, SequenceSpec] = {}
    seq_rows = dm.get('sequences') or []
    for i, sq in enumerate(seq_rows):
        name = str(sq.get('name', '')).strip()
        if not name:
            continue
        steps: list[SequenceStep] = []
        for j, step in enumerate(sq.get('steps') or []):
            st = str(step.get('station') or '').strip()
            if st.lower() not in stations:
                err(f"Sequence '{name}' step {j + 1}: station '{st}' has no Station module.")
                continue
            assigns = []
            for tgt, val in _split_assignments(step.get('assignments')):
                try:
                    if not val:
                        raise ExpressionError(f"assignment '{tgt}' has no value (use name = value)")
                    assigns.append(_compile_target(tgt, variables, symbols) + (compile_expression(val, symbols),))
                except ExpressionError as e:
                    err(f"Sequence '{name}' step {j + 1}: {e}")
            steps.append(SequenceStep(st.lower(), assigns))
        if not steps:
            err(f"Sequence '{name}' has no steps.")
        sequences[i + 1] = SequenceSpec(name, i + 1, steps)

    # ---- Distances / Transporters ----
    distance_sets: dict[str, dict[tuple[str, str], float]] = {}
    for d in dm.get('distances') or []:
        name = str(d.get('name', '')).strip()
        if not name:
            continue
        table: dict[tuple[str, str], float] = {}
        for j, en in enumerate(d.get('entries') or []):
            a, b = str(en.get('from') or '').strip().lower(), str(en.get('to') or '').strip().lower()
            try:
                dist_v = _f(en.get('distance'), f"Distance '{name}' row {j + 1}")
                if dist_v < 0 or not a or not b:
                    raise ExpressionError(f"Distance '{name}' row {j + 1} needs two stations and a distance >= 0")
            except ExpressionError as e:
                err(str(e))
                continue
            table[(a, b)] = dist_v
        for (a, b), v in list(table.items()):
            table.setdefault((b, a), v)   # Arena: distances are symmetric unless given both ways
        distance_sets[name.lower()] = table

    transporters: dict[str, TransporterSpec] = {}
    for t in dm.get('transporters') or []:
        name = str(t.get('name', '')).strip()
        if not name:
            continue
        try:
            units = int(_f(t.get('units', 1), f"Transporter '{name}' number of units"))
            if units < 1:
                raise ExpressionError(f"Transporter '{name}' needs at least 1 unit")
            vel = to_base_velocity(t.get('velocity', 1), t.get('timeUnits'), f"Transporter '{name}' velocity")
        except ExpressionError as e:
            err(str(e))
            continue
        dset = str(t.get('distanceSet') or '').strip().lower()
        if dset not in distance_sets:
            err(f"Transporter '{name}': distance set '{t.get('distanceSet') or ''}' does not exist.")
            continue
        init = str(t.get('initialStation') or '').strip().lower()
        if not init:
            init = next(iter(distance_sets[dset]), ('', ''))[0]
        if init not in stations:
            err(f"Transporter '{name}': initial station '{t.get('initialStation') or init}' has no Station module.")
            continue
        transporters[name.lower()] = TransporterSpec(name, name.lower(), units, vel, distance_sets[dset], init)

    # ---- Segments / Conveyors ----
    segment_sets: dict[str, tuple[list[tuple[str, float]], bool]] = {}
    for sg in dm.get('segments') or []:
        name = str(sg.get('name', '')).strip()
        if not name:
            continue
        begin = str(sg.get('beginningStation') or '').strip().lower()
        pos = 0.0
        path = [(begin, 0.0)]
        ok = bool(begin)
        for j, en in enumerate(sg.get('entries') or []):
            try:
                length = _f(en.get('length'), f"Segment '{name}' row {j + 1} length")
                if length <= 0:
                    raise ExpressionError(f"Segment '{name}' row {j + 1}: length must be > 0")
            except ExpressionError as e:
                err(str(e))
                ok = False
                continue
            pos += length
            path.append((str(en.get('nextStation') or '').strip().lower(), pos))
        if not ok or len(path) < 2:
            err(f"Segment '{name}' needs a beginning station and at least one next station.")
            continue
        loop = path[-1][0] == path[0][0]
        segment_sets[name.lower()] = (path, loop)

    conveyors: dict[str, ConveyorSpec] = {}
    for cv in dm.get('conveyors') or []:
        name = str(cv.get('name', '')).strip()
        if not name:
            continue
        seg = segment_sets.get(str(cv.get('segmentSet') or '').strip().lower())
        if not seg:
            err(f"Conveyor '{name}': segment set '{cv.get('segmentSet') or ''}' does not exist.")
            continue
        try:
            vel = to_base_velocity(cv.get('velocity', 1), cv.get('timeUnits'), f"Conveyor '{name}' velocity")
            cell = _f(cv.get('cellSize', 1), f"Conveyor '{name}' cell size")
            if cell <= 0:
                raise ExpressionError(f"Conveyor '{name}': cell size must be > 0")
        except ExpressionError as e:
            err(str(e))
            continue
        path, loop = seg
        total = path[-1][1]
        cells = max(1, int(round(total / cell)))
        station_cells: dict[str, int] = {}
        for st, p in path:
            c_idx = int(round(p / cell))
            if loop:
                c_idx %= cells
            else:
                c_idx = min(c_idx, cells)   # a line has positions 0..cells (both ends are stations)
            station_cells.setdefault(st, c_idx)
        for st in station_cells:
            if st not in stations:
                warn(f"Conveyor '{name}': station '{st}' has no Station module; entities cannot be conveyed to it.")
        conveyors[name.lower()] = ConveyorSpec(
            name, name.lower(), cells, loop, station_cells, cell / vel,
            (cv.get('type') or 'Non-Accumulating') == 'Accumulating',
            (cv.get('initialStatus') or 'Active') == 'Active')

    # ---- Files ----
    files: dict[str, FileSpec] = {}
    for fl in dm.get('files') or []:
        name = str(fl.get('name', '')).strip()
        if not name:
            continue
        text = str(fl.get('content') or '')
        delim = fl.get('delimiter') or 'Comma'
        rows = []
        for line in text.splitlines():
            if not line.strip():
                continue
            parts = [x.strip() for x in (line.split(',') if delim == 'Comma' else line.split())]
            rows.append(parts)
        if fl.get('skipHeader') and rows:
            rows = rows[1:]
        if not rows:
            warn(f"File '{name}' has no records.")
        eof = fl.get('endOfFile') or 'Dispose'
        if eof not in ('Dispose', 'Rewind', 'Error', 'Ignore'):
            err(f"File '{name}': unknown end-of-file action '{eof}'.")
        files[name.lower()] = FileSpec(name, name.lower(), rows, eof)

    # ---- Nodes ----
    nodes: dict[str, NodeSpec] = {}
    names_seen: dict[str, str] = {}
    for n in nodes_raw:
        nid = str(n.get('id', ''))
        ntype = n.get('type')
        cfg = n.get('config') or {}
        name = str(cfg.get('name', '')).strip()
        if not nid or ntype is None:
            err('A module without an id or type was found.')
            continue
        if ntype in ANNOTATION_TYPES:
            continue   # animation / drawing objects are not part of the simulation logic
        if not name:
            err(f'A {ntype} module has no name.', nid)
            name = f'{ntype} ({nid[:6]})'
        if name.lower() in names_seen:
            err(f"Module name '{name}' is used by more than one module. Module names must be unique.", nid)
        names_seen[name.lower()] = nid
        nodes[nid] = NodeSpec(nid, ntype, name)

    if not any(n.type == 'Create' for n in nodes.values()):
        err('The model needs at least one Create module.')

    # ---- Animation objects that show expressions (evaluated during replication 1) ----
    watchers: list[tuple[str, str, str, CompiledExpression]] = []
    for n in nodes_raw:
        ntype = n.get('type')
        if ntype not in WATCH_TYPES:
            continue
        nid = str(n.get('id', ''))
        cfg = n.get('config') or {}
        label = str(cfg.get('name') or ntype)
        texts = ([(f"{nid}:{i}", s.get('expression')) for i, s in enumerate(cfg.get('series') or [])]
                 if ntype == 'Plot' else [(f'{nid}:0', cfg.get('expression'))])
        for key, text in texts:
            try:
                watchers.append((key, nid, label, compile_expression(text if text not in (None, '') else '', symbols)))
            except ExpressionError as e:
                err(f"'{label}': expression: {e}", nid)

    # ---- Connections ----
    raw_cfg = {str(n.get('id')): n.get('config') or {} for n in nodes_raw}
    for e in edges_raw:
        src, tgt = str(e.get('source', '')), str(e.get('target', ''))
        handle = e.get('sourceHandle') or 'out'
        if src not in nodes or tgt not in nodes:
            warn('A connection to a missing module was ignored.')
            continue
        spec = nodes[src]
        if handle in spec.exits:
            err(f"'{spec.name}': its {EXIT_LABEL.get(handle, handle + ' exit')} has more than one connection.", src)
            continue
        if nodes[tgt].type == 'Create':
            err(f"'{spec.name}' is connected into Create module '{nodes[tgt].name}', which has no entry point.", src)
            continue
        entry = e.get('targetHandle') or 'in'
        if nodes[tgt].type == 'Match':
            n_in = match_count((raw_cfg.get(tgt) or {}))
            if entry not in [f'in{i + 1}' for i in range(n_in)]:
                err(f"'{spec.name}' is connected to Match module '{nodes[tgt].name}' without choosing one of its "
                    f"{n_in} entry points.", src)
                continue
            spec.exits[handle] = f'{tgt}#{entry}'
        else:
            spec.exits[handle] = tgt

    def ex(text: Any, node: NodeSpec, what: str) -> Optional[CompiledExpression]:
        try:
            return compile_expression(text if text not in (None, '') else '', symbols)
        except ExpressionError as e:
            err(f"'{node.name}': {what}: {e}", node.id)
            return None

    def dist(d: Any, node: NodeSpec, what: str) -> Optional[CompiledDistribution]:
        try:
            return compile_distribution(d or {}, symbols)
        except ExpressionError as e:
            err(f"'{node.name}': {what}: {e}", node.id)
            return None

    entity_types: list[str] = [str(e.get('name')).strip() for e in dm.get('entities') or [] if e.get('name')]
    holding_costs: dict[str, float] = {}
    initial_pictures: dict[str, str] = {}
    for ent in dm.get('entities') or []:
        if ent.get('name') and ent.get('initialPicture'):
            initial_pictures[str(ent.get('name')).strip().lower()] = picture_name(ent.get('initialPicture'))
    for ent in dm.get('entities') or []:
        raw = ent.get('costPerHour')
        if not ent.get('name') or raw in (None, ''):
            continue
        try:
            v = _f(raw, 'Holding Cost / Hour')
            if v < 0:
                raise ExpressionError('Holding Cost / Hour cannot be negative')
            holding_costs[str(ent.get('name')).strip().lower()] = v
        except ExpressionError as exc:
            err(f"Entity '{ent.get('name')}': {exc}")
    raw_by_id = {str(n.get('id')): n for n in nodes_raw}

    for nid, spec in nodes.items():
        cfg = raw_by_id[nid].get('config') or {}
        c = spec.c

        needed = required_exits(spec.type, cfg)
        for h in needed:
            if h not in spec.exits:
                err(f"'{spec.name}': {EXIT_LABEL.get(h, 'exit ' + h)} is not connected.", nid)
        for h in list(spec.exits):
            if h not in needed:
                warn(f"'{spec.name}': connection from '{h}' is not used by this module type and was ignored.", nid)
                del spec.exits[h]

        if spec.type == 'Create':
            etype = str(cfg.get('entityType') or '').strip()
            if not etype:
                err(f"'{spec.name}': Entity Type is required.", nid)
            elif etype.lower() not in [t.lower() for t in entity_types]:
                entity_types.append(etype)  # Arena adds new entity types automatically
            c['entity_type'] = etype or 'Entity 1'
            d = dist(cfg.get('timeBetweenArrivals'), spec, 'Time Between Arrivals')
            c['tba'] = d
            c['tba_factor'] = to_base_units(d.units if d else None)
            if d and d.kind == 'Schedule':
                sch = schedules.get((d.schedule_name or '').lower())
                if not sch:
                    err(f"'{spec.name}': arrival schedule '{d.schedule_name}' does not exist or has no durations.", nid)
                elif sch.type != 'Arrival':
                    warn(f"'{spec.name}': schedule '{sch.name}' is used for arrivals but its type is {sch.type}.", nid)
                c['schedule'] = sch
            c['per_arrival'] = ex(cfg.get('entitiesPerArrival', 1), spec, 'Entities per Arrival')
            try:
                ma = _f(cfg.get('maxArrivals', -1), 'Max Arrivals')
                c['max_arrivals'] = math.inf if ma < 0 else ma
            except ExpressionError as e:
                err(f"'{spec.name}': {e}", nid)
                c['max_arrivals'] = math.inf
            try:
                fc = _f(cfg.get('firstCreation', 0) or 0, 'First Creation')
                if fc < 0:
                    raise ExpressionError('First Creation must be >= 0')
                c['first'] = fc * c['tba_factor']
            except ExpressionError as e:
                err(f"'{spec.name}': {e}", nid)
                c['first'] = 0.0

        elif spec.type == 'Process':
            action = cfg.get('action') or 'Seize Delay Release'
            if action not in ('Delay', 'Seize Delay', 'Seize Delay Release', 'Delay Release'):
                err(f"'{spec.name}': unknown action '{action}'.", nid)
                action = 'Delay'
            if cfg.get('type') == 'SubModel':
                err(f"'{spec.name}': Process type SubModel is not supported yet; use Standard.", nid)
            c['seize'] = action.startswith('Seize')
            c['release'] = action.endswith('Release')
            c['delay_enabled'] = 'Delay' in action
            res_list: list[tuple[ResourceSpec, CompiledExpression]] = []
            if c['seize'] or c['release']:
                entries = cfg.get('resources') or []
                if not entries:
                    err(f"'{spec.name}': action {action} needs at least one resource.", nid)
                for r in entries:
                    rname = str(r.get('resourceName') or '').strip()
                    rspec = resources.get(rname.lower())
                    if not rspec:
                        err(f"'{spec.name}': resource '{rname}' does not exist.", nid)
                        continue
                    q = ex(r.get('quantity', 1), spec, f"quantity of '{rname}'")
                    if q is not None and q.constant is not None and (q.constant <= 0 or q.constant != int(q.constant)):
                        err(f"'{spec.name}': quantity of '{rname}' must be a whole number >= 1.", nid)
                    elif q is not None:
                        res_list.append((rspec, q))
            c['resources'] = res_list
            prio_raw = str(cfg.get('priority') or 'Medium(2)').strip()
            if prio_raw.lower() in PRIORITY_NAMES:
                v = PRIORITY_NAMES[prio_raw.lower()]
                c['priority'] = compile_expression(v)
            else:
                c['priority'] = ex(prio_raw, spec, 'Priority')
            if c['delay_enabled']:
                d = dist(cfg.get('delay'), spec, 'Delay')
                c['delay'] = d
                c['delay_factor'] = to_base_units((d.units if d else None) or cfg.get('units'))
            alloc = cfg.get('allocation') or 'Value Added'
            if alloc not in ('Value Added', 'Non-Value Added', 'Transfer', 'Wait', 'Other'):
                err(f"'{spec.name}': unknown allocation '{alloc}'.", nid)
                alloc = 'Value Added'
            c['allocation'] = alloc
            if c['seize']:
                c['queue'] = make_queue(f'{spec.name}.Queue')

        elif spec.type == 'Decide':
            dtype = cfg.get('type') or '2-Way by Chance'
            c['dtype'] = dtype
            if dtype == '2-Way by Chance':
                try:
                    p = _f(cfg.get('percentTrue', 50), 'Percent True')
                    if not 0 <= p <= 100:
                        raise ExpressionError('Percent True must be between 0 and 100')
                    c['p'] = p / 100.0
                except ExpressionError as e:
                    err(f"'{spec.name}': {e}", nid)
            elif dtype == '2-Way by Condition':
                c['cond'] = ex(cfg.get('condition'), spec, 'Condition')
            elif dtype in ('N-Way by Chance', 'N-Way by Condition'):
                outs = cfg.get('outputs') or []
                if not outs:
                    err(f"'{spec.name}': N-Way Decide needs at least one condition.", nid)
                if dtype == 'N-Way by Chance':
                    probs = []
                    for i, o in enumerate(outs):
                        try:
                            v = _f(o.get('value'), f"percentage {i + 1}")
                            if v < 0:
                                raise ExpressionError(f'percentage {i + 1} must be >= 0')
                            probs.append(v / 100.0)
                        except ExpressionError as e:
                            err(f"'{spec.name}': {e}", nid)
                    if sum(probs) > 1 + 1e-9:
                        err(f"'{spec.name}': percentages add up to more than 100.", nid)
                    c['probs'] = probs
                else:
                    c['conds'] = [ex(o.get('value'), spec, f'condition {i + 1}') for i, o in enumerate(outs)]
            else:
                err(f"'{spec.name}': unknown Decide type '{dtype}'.", nid)

        elif spec.type == 'Batch':
            c['size'] = ex(cfg.get('batchSize', 2), spec, 'Batch Size')
            if c['size'] is not None and c['size'].constant is not None and (c['size'].constant < 1 or c['size'].constant != int(c['size'].constant)):
                err(f"'{spec.name}': Batch Size must be a whole number >= 1.", nid)
            c['temporary'] = (cfg.get('type') or 'Permanent') == 'Temporary'
            c['by_attr'] = None
            if cfg.get('rule') == 'By Attribute':
                attr = str(cfg.get('attributeName') or '').strip().lower()
                if not attr:
                    err(f"'{spec.name}': rule By Attribute needs an attribute name.", nid)
                c['by_attr'] = attr or None
            crit = cfg.get('saveCriterion') or 'Last'
            if crit not in ('First', 'Last', 'Sum', 'Product'):
                err(f"'{spec.name}': unknown save criterion '{crit}'.", nid)
            c['criterion'] = crit
            rep = str(cfg.get('representativeEntityType') or '').strip()
            c['rep_type'] = rep or None
            if rep and rep.lower() not in [t.lower() for t in entity_types]:
                entity_types.append(rep)
            c['queue'] = make_queue(f'{spec.name}.Queue')

        elif spec.type == 'Separate':
            stype = cfg.get('type') or 'Duplicate Original'
            c['split'] = stype == 'Split Existing Batch'
            if not c['split']:
                c['dups'] = ex(cfg.get('numDuplicates', 1), spec, '# of Duplicates')
            c['retain'] = (cfg.get('memberAttributes') or 'Take Attribute Values from Original') != 'Take Specific Values'

        elif spec.type == 'Assign':
            items = []
            for i, a in enumerate(cfg.get('assignments') or []):
                atype = a.get('type') or 'Attribute'
                label = f'assignment {i + 1}'
                if atype in ('Attribute', 'Variable', 'Other'):
                    target = str((a.get('variableName') if atype == 'Variable' else a.get('attributeName')) or '').strip()
                    if not target:
                        err(f"'{spec.name}': {label} has no {'variable' if atype == 'Variable' else 'attribute'} name.", nid)
                        continue
                    key = target.lower()
                    m = re.fullmatch(r'(.+?)\s*\((.*)\)', target)
                    indices: list[CompiledExpression] = []
                    if m and m.group(1).strip().lower() in variables:
                        key = m.group(1).strip().lower()
                        for part in m.group(2).split(','):
                            ie = ex(part, spec, f'{label} index')
                            if ie is not None:
                                indices.append(ie)
                    is_var = key in variables
                    if atype == 'Variable' and not is_var:
                        err(f"'{spec.name}': {label}: variable '{target}' does not exist (add it in the Variable spreadsheet).", nid)
                        continue
                    if is_var:
                        vs = variables[key]
                        needed = (1 if vs.cols == 0 else 2) if vs.rows else 0
                        if len(indices) != needed:
                            err(f"'{spec.name}': {label}: variable '{vs.name}' needs {needed} index(es).", nid)
                            continue
                    value = ex(a.get('value'), spec, f'{label} value')
                    if value is not None:
                        items.append(('variable' if is_var else 'attribute', key, indices, value))
                elif atype == 'Entity Type':
                    etype = str(a.get('value') or '').strip()
                    if not etype:
                        err(f"'{spec.name}': {label}: new entity type is empty.", nid)
                        continue
                    if etype.lower() not in [t.lower() for t in entity_types]:
                        entity_types.append(etype)
                    items.append(('entity_type', etype, [], None))
                elif atype == 'Picture':
                    pic = picture_name(a.get('value'))
                    if not pic:
                        err(f"'{spec.name}': {label}: picture name is empty.", nid)
                        continue
                    if pic.lower() not in _PICTURE_BY_LOWER:
                        warn(f"'{spec.name}': picture '{pic}' is not in the picture library "
                             f"({', '.join(PICTURES)}); the animation shows a ball.", nid)
                    items.append(('picture', pic, [], None))
                else:
                    err(f"'{spec.name}': unknown assignment type '{atype}'.", nid)
            c['items'] = items

        elif spec.type == 'Record':
            rtype = cfg.get('type') or 'Count'
            c['rtype'] = rtype
            if rtype == 'Count':
                c['counter'] = str(cfg.get('counterName') or spec.name).strip()
                c['value'] = ex(cfg.get('value') if cfg.get('value') not in (None, '') else 1, spec, 'Value')
            elif rtype in ('Time Interval', 'Time Between', 'Expression'):
                c['tally'] = str(cfg.get('tallyName') or spec.name).strip()
                if rtype == 'Time Interval':
                    attr = str(cfg.get('attribute') or '').strip().lower()
                    if not attr:
                        err(f"'{spec.name}': Time Interval needs an attribute name.", nid)
                    c['attr'] = attr
                if rtype == 'Expression':
                    c['value'] = ex(cfg.get('value'), spec, 'Value')
            elif rtype != 'Entity Statistics':
                err(f"'{spec.name}': unknown record type '{rtype}'.", nid)

        elif spec.type == 'Dispose':
            c['record'] = bool(cfg.get('recordEntityStatistics', True))
        elif spec.type == 'Station':
            c['station'] = station_name(cfg).lower()
        elif spec.type in ('Route', 'Transport', 'Convey'):
            c['dest'] = compile_destination(cfg, spec, stations, symbols, err)
            if spec.type == 'Route':
                d = dist(cfg.get('routeTime') or {'type': 'Constant', 'value': 0}, spec, 'Route Time')
                c['time'] = d
                c['time_factor'] = to_base_units(d.units if d else None)
        if spec.type in ('Request', 'Transport', 'Free'):
            tname = str(cfg.get('transporterName') or '').strip()
            if tname.lower() not in transporters:
                err(f"'{spec.name}': transporter '{tname}' does not exist.", nid)
            c['transporter'] = tname.lower()
            if spec.type == 'Request':
                rule = cfg.get('selectionRule') or 'Cyclical'
                if rule not in ('Cyclical', 'Random', 'Preferred Order', 'Smallest Distance', 'Largest Distance'):
                    err(f"'{spec.name}': unknown selection rule '{rule}'.", nid)
                c['rule'] = rule
                prio_raw = str(cfg.get('priority') or 'Medium(2)').strip()
                c['priority'] = PRIORITY_NAMES.get(prio_raw.lower(), 2.0)
                c['queue'] = make_queue(f'{spec.name}.Queue')
        if spec.type in ('Access', 'Convey', 'Exit', 'Start', 'Stop'):
            cname = str(cfg.get('conveyorName') or '').strip()
            if cname.lower() not in conveyors:
                err(f"'{spec.name}': conveyor '{cname}' does not exist.", nid)
            c['conveyor'] = cname.lower()
            if spec.type == 'Access':
                c['cells'] = ex(cfg.get('numberOfCells', 1), spec, '# of Cells')
                c['queue'] = make_queue(f'{spec.name}.Queue')
        if spec.type == 'ReadWrite':
            if (cfg.get('type') or 'Read from File') != 'Read from File':
                err(f"'{spec.name}': only 'Read from File' is supported.", nid)
            fname = str(cfg.get('fileName') or '').strip()
            if fname.lower() not in files:
                err(f"'{spec.name}': file '{fname}' does not exist (add it in the File spreadsheet).", nid)
            c['file'] = fname.lower()
            targets = []
            for i, a in enumerate(cfg.get('assignments') or []):
                try:
                    targets.append(_compile_target(str(a.get('target') or ''), variables, symbols))
                except ExpressionError as e:
                    err(f"'{spec.name}': assignment {i + 1}: {e}", nid)
            if not targets:
                err(f"'{spec.name}': add at least one attribute or variable to read into.", nid)
            c['targets'] = targets
        if spec.type in ('Seize', 'Release'):
            entries = cfg.get('resources') or []
            if not entries:
                err(f"'{spec.name}': add at least one resource.", nid)
            res_list = []
            for r in entries:
                rname = str(r.get('resourceName') or '').strip()
                rspec = resources.get(rname.lower())
                if not rspec:
                    err(f"'{spec.name}': resource '{rname}' does not exist.", nid)
                    continue
                q = ex(r.get('quantity', 1), spec, f"quantity of '{rname}'")
                if q is not None:
                    res_list.append((rspec, q))
            c['resources'] = res_list
            c['seize'] = spec.type == 'Seize'
            c['release'] = spec.type == 'Release'
            rstate = str(cfg.get('resourceState') or '').strip() if spec.type == 'Seize' else ''
            c['resource_state'] = None
            if rstate:
                for rspec, _q in res_list:
                    names = {x.lower(): x for x, _a in rspec.state_set or []}
                    if rspec.state_set is None:
                        err(f"'{spec.name}': Resource State '{rstate}' needs a StateSet for resource '{rspec.name}' "
                            f"(Resource spreadsheet, StateSet Name).", nid)
                    elif rstate.lower() not in names:
                        err(f"'{spec.name}': state '{rstate}' is not in the StateSet of resource '{rspec.name}'.", nid)
                    else:
                        c['resource_state'] = names[rstate.lower()]
            c['delay_enabled'] = False
            c['allocation'] = 'Wait'
            if spec.type == 'Seize':
                prio_raw = str(cfg.get('priority') or 'Medium(2)').strip()
                c['priority'] = compile_expression(PRIORITY_NAMES[prio_raw.lower()]) if prio_raw.lower() in PRIORITY_NAMES \
                    else ex(prio_raw, spec, 'Priority')
                c['queue'] = make_queue(f'{spec.name}.Queue')
        if spec.type == 'Delay':
            d = dist(cfg.get('delay'), spec, 'Delay Time')
            c['delay'] = d
            c['delay_factor'] = to_base_units(d.units if d else None)
            alloc = cfg.get('allocation') or 'Value Added'
            if alloc not in ('Value Added', 'Non-Value Added', 'Transfer', 'Wait', 'Other'):
                err(f"'{spec.name}': unknown allocation '{alloc}'.", nid)
            c['allocation'] = alloc
            c['seize'] = c['release'] = False
            c['delay_enabled'] = True
            c['resources'] = []
        if spec.type == 'Hold':
            htype = cfg.get('type') or 'Wait for Signal'
            c['htype'] = htype
            c['queue'] = make_queue(f'{spec.name}.Queue')
            if htype == 'Wait for Signal':
                c['value'] = ex(cfg.get('waitForValue'), spec, 'Wait for Value')
                c['limit'] = ex(cfg.get('limit'), spec, 'Limit') if str(cfg.get('limit') or '').strip() else None
            elif htype == 'Scan for Condition':
                c['cond'] = ex(cfg.get('condition'), spec, 'Condition')
            else:
                err(f"'{spec.name}': Hold type '{htype}' is not supported (use Wait for Signal or Scan for Condition).", nid)
        if spec.type == 'Signal':
            c['value'] = ex(cfg.get('signalValue'), spec, 'Signal Value')
            c['limit'] = ex(cfg.get('limit'), spec, 'Limit') if str(cfg.get('limit') or '').strip() else None
        if spec.type == 'Match':
            n = match_count(cfg)
            c['n'] = n
            c['queues'] = [make_queue(f'{spec.name}.Queue{i + 1}') for i in range(n)]
            c['attr'] = None
            if (cfg.get('matchType') or 'Any Entities') == 'Based on Attribute':
                attr = str(cfg.get('attributeName') or '').strip().lower()
                if not attr:
                    err(f"'{spec.name}': Based on Attribute needs an attribute name.", nid)
                c['attr'] = attr or None
        if spec.type not in KNOWN_TYPES:
            err(f"Module type '{spec.type}' is not supported.", nid)

    # Every station that entities can be sent to needs its Station module.
    if errors:
        return None, errors, warnings
    return CompiledModel(nodes, run, symbols, resources, queues, schedules, variables,
                         entity_types, warnings, watchers, stations, station_names, station_numbers, sequences,
                         transporters, conveyors, files, holding_costs, initial_pictures,
                         time_unit_factor(run.base_unit, 'Hours', run.hours_per_day)), errors, warnings


# Entity pictures of the animation (same list as frontend/src/animation/pictures.tsx).
PICTURES = ('Person', 'Man', 'Woman', 'Ball', 'Blue Ball', 'Red Ball', 'Green Ball', 'Yellow Ball', 'Box', 'Package',
            'Report', 'Blue Page', 'Red Page', 'Green Page', 'Yellow Page', 'Envelope', 'Telephone', 'Truck',
            'Airplane', 'Widget')
_PICTURE_BY_LOWER = {p.lower(): p for p in PICTURES}


def picture_name(raw: Any) -> str:
    """Canonical picture name: 'picture.report' / 'Report' -> 'Report'; unknown names are kept as typed."""
    s = str(raw or '').strip()
    if s.lower().startswith('picture.'):
        s = s[8:].strip()
    return _PICTURE_BY_LOWER.get(s.lower(), s)


# Animate toolbar objects (shown during the animation) and Draw toolbar shapes: no simulation logic.
WATCH_TYPES = {'Variable', 'Level', 'Plot', 'Histogram'}
# Not simulation logic: animation / drawing objects and Submodels (a canvas grouping of modules;
# connections stay between the real modules).
ANNOTATION_TYPES = WATCH_TYPES | {'Clock', 'Date', 'AnimQueue', 'AnimResource', 'Line', 'Box', 'Ellipse', 'Text', 'Submodel'}

KNOWN_TYPES = {'Create', 'Dispose', 'Process', 'Decide', 'Batch', 'Separate', 'Assign', 'Record', 'Station', 'Route',
               'Request', 'Transport', 'Free', 'Access', 'Convey', 'Exit', 'Start', 'Stop', 'ReadWrite',
               'Hold', 'Signal', 'Seize', 'Delay', 'Release', 'Match'}


def _compile_target(text: str, variables: dict[str, VariableSpec], symbols: SymbolTable) -> tuple[str, str, list[CompiledExpression]]:
    """Target of an assignment: attribute, Entity.* system attribute, or variable (with indices)."""
    t = text.strip()
    if not t:
        raise ExpressionError('the target name is empty')
    key = t.lower()
    m = re.fullmatch(r'(.+?)\s*\((.*)\)', t)
    indices: list[CompiledExpression] = []
    if m and m.group(1).strip().lower() in variables:
        key = m.group(1).strip().lower()
        indices = [compile_expression(part, symbols) for part in m.group(2).split(',')]
    if key in ('entity.station', 'entity.sequence', 'entity.jobstep'):
        return ('system', key, [])
    if key in variables:
        vs = variables[key]
        needed = (1 if vs.cols == 0 else 2) if vs.rows else 0
        if len(indices) != needed:
            raise ExpressionError(f"variable '{vs.name}' needs {needed} index(es)")
        return ('variable', key, indices)
    return ('attribute', key, [])


def compile_destination(cfg: dict[str, Any], spec: NodeSpec, stations: dict[str, str], symbols: SymbolTable, err: Any) -> tuple[str, Any]:
    dtype = cfg.get('destinationType') or 'Station'
    if dtype == 'Station':
        st = str(cfg.get('stationName') or '').strip()
        if st.lower() not in stations:
            err(f"'{spec.name}': destination station '{st}' has no Station module.", spec.id)
        return ('station', st.lower())
    if dtype == 'By Sequence':
        return ('sequence', None)
    if dtype == 'Attribute':
        attr = str(cfg.get('attributeName') or '').strip().lower()
        if not attr:
            err(f"'{spec.name}': destination attribute name is empty.", spec.id)
        return ('attribute', attr)
    if dtype == 'Expression':
        try:
            return ('expression', compile_expression(cfg.get('expression') or '', symbols))
        except ExpressionError as e:
            err(f"'{spec.name}': destination expression: {e}", spec.id)
            return ('expression', None)
    err(f"'{spec.name}': unknown destination type '{dtype}'.", spec.id)
    return ('station', '')

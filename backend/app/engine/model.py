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
class ResourceSpec:
    name: str
    key: str
    kind: str                     # 'Fixed Capacity' | 'Based on Schedule' | 'Infinite Capacity'
    capacity: float               # math.inf for infinite
    schedule: Optional[ScheduleSpec] = None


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


# --- Helpers --------------------------------------------------------------------

PRIORITY_NAMES = {'high(1)': 1.0, 'medium(2)': 2.0, 'low(3)': 3.0, 'high': 1.0, 'medium': 2.0, 'low': 3.0}

EXIT_LABEL = {'out': 'exit', 'true': 'True exit', 'false': 'False exit',
              'original': 'Original exit', 'duplicate': 'Duplicate exit', 'else': 'Else exit'}


def decide_exits(cfg: dict[str, Any]) -> list[str]:
    dtype = cfg.get('type', '2-Way by Chance')
    if dtype.startswith('2-Way'):
        return ['true', 'false']
    return [f'cond{i}' for i in range(len(cfg.get('outputs') or []))] + ['else']


def required_exits(node_type: str, cfg: dict[str, Any]) -> list[str]:
    if node_type == 'Dispose':
        return []
    if node_type == 'Decide':
        return decide_exits(cfg)
    if node_type == 'Separate':
        if cfg.get('type') == 'Split Existing Batch':
            return ['original']
        return ['original', 'duplicate']
    return ['out']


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
    return sym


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
        if not name:
            err(f'A {ntype} module has no name.', nid)
            name = f'{ntype} ({nid[:6]})'
        if name.lower() in names_seen:
            err(f"Module name '{name}' is used by more than one module. Module names must be unique.", nid)
        names_seen[name.lower()] = nid
        nodes[nid] = NodeSpec(nid, ntype, name)

    if not any(n.type == 'Create' for n in nodes.values()):
        err('The model needs at least one Create module.')

    # ---- Connections ----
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
                    items.append(('picture', str(a.get('value') or '').strip(), [], None))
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
        else:
            err(f"Module type '{spec.type}' is not supported.", nid)

    if errors:
        return None, errors, warnings
    return CompiledModel(nodes, run, symbols, resources, queues, schedules, variables,
                         entity_types, warnings), errors, warnings

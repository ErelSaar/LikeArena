"""
LikeArena Discrete-Event Simulation Engine.
Implements Arena Basic Process module semantics using SimPy.

Supported modules: Create, Dispose, Process, Decide, Batch, Separate, Assign, Record
"""
from __future__ import annotations
import simpy
import numpy as np
from typing import Any, Optional
from dataclasses import dataclass, field

from .distributions import DistributionSampler, time_unit_factor
from .statistics import (
    EntityStatCollector, ResourceStatCollector, QueueStatCollector,
    CounterStat, TallyStat
)


@dataclass
class Entity:
    """Represents an entity moving through the model."""
    entity_id: str
    entity_type: str
    create_time: float
    attributes: dict[str, float] = field(default_factory=dict)
    va_time: float = 0.0
    nva_time: float = 0.0
    wait_time: float = 0.0
    transfer_time: float = 0.0
    # For batch/separate
    batch_members: list['Entity'] = field(default_factory=list)
    is_representative: bool = True


class SimulationEngine:
    def __init__(self, model: dict[str, Any], seed: int = 12345):
        self.model = model
        self.seed = seed
        self.rng = np.random.default_rng(seed)
        self.sampler = DistributionSampler(self.rng)
        self.events: list[dict] = []
        self.entity_stats: dict[str, EntityStatCollector] = {}
        self.resource_stats: dict[str, ResourceStatCollector] = {}
        self.queue_stats: dict[str, QueueStatCollector] = {}
        self.counters: dict[str, CounterStat] = {}
        self.tallies: dict[str, TallyStat] = {}
        self._entity_counter: int = 0
        self._base_unit = model.get('runSetup', {}).get('timeUnit', 'Minutes')

    def _new_entity_id(self) -> str:
        self._entity_counter += 1
        return f'e{self._entity_counter}'

    def _log(self, time: float, entity_id: str, action: str, module_id: str, data: Optional[dict] = None) -> None:
        self.events.append({
            'time': round(time, 6),
            'entityId': entity_id,
            'action': action,
            'moduleId': module_id,
            'data': data or {},
        })

    def _get_config(self, node_id: str) -> dict[str, Any]:
        for node in self.model.get('nodes', []):
            if node['id'] == node_id:
                return node.get('config', {})
        return {}

    def _get_nodes_by_type(self, module_type: str) -> list[dict]:
        return [n for n in self.model.get('nodes', []) if n['type'] == module_type]

    def _get_successors(self, node_id: str, handle: str = 'out') -> list[str]:
        """Return target node IDs for edges from node_id with the given source handle."""
        targets = []
        for edge in self.model.get('edges', []):
            src = edge.get('source')
            sh = edge.get('sourceHandle', 'out')
            if src == node_id and sh == handle:
                targets.append(edge['target'])
        return targets

    def _convert_time(self, value: float, from_unit: str) -> float:
        """Convert time value from from_unit to base simulation unit."""
        return value * time_unit_factor(from_unit, self._base_unit)

    def _sample_dist(self, dist: dict[str, Any]) -> float:
        """Sample from distribution and convert to base units."""
        from_unit = dist.get('units', self._base_unit)
        factor = time_unit_factor(from_unit, self._base_unit)
        return self.sampler.sample(dist) * factor

    def run(self, replication: int = 0) -> dict[str, Any]:
        """Run one replication, return results dict."""
        run_setup = self.model.get('runSetup', {})
        replication_length = float(run_setup.get('replicationLength', 480))
        warmup = float(run_setup.get('warmupPeriod', 0))

        # Initialize SimPy environment
        env = simpy.Environment()

        # Initialize resources
        resources: dict[str, simpy.Resource] = {}
        data_modules = self.model.get('dataModules', {})
        for r in data_modules.get('resources', []):
            name = r['name']
            cap = int(r.get('capacity', 1))
            resources[name] = simpy.Resource(env, capacity=cap)
            stat = ResourceStatCollector(name, cap)
            stat.start(0, warmup)
            self.resource_stats[name] = stat

        # Initialize queue stats
        for node in self._get_nodes_by_type('Process'):
            q_name = f"{node['config']['name']}.Queue"
            stat = QueueStatCollector(q_name)
            stat.start(0, warmup)
            self.queue_stats[q_name] = stat

        # Initialize entity stats
        for e in data_modules.get('entities', []):
            stat = EntityStatCollector(e['name'])
            stat.start(0, warmup)
            self.entity_stats[e['name']] = stat

        # Initialize variables
        variables: dict[str, float] = {}
        for v in data_modules.get('variables', []):
            try:
                variables[v['name']] = float(v.get('initialValue', 0))
            except (ValueError, TypeError):
                variables[v['name']] = 0.0

        # Create process context
        ctx = {
            'env': env,
            'resources': resources,
            'variables': variables,
            'replication_length': replication_length,
            'warmup': warmup,
        }

        # Batch queues (node_id -> list of waiting entities + store)
        batch_stores: dict[str, list[Entity]] = {}

        # Start Create processes
        for create_node in self._get_nodes_by_type('Create'):
            env.process(self._create_process(ctx, create_node, batch_stores))

        # Run simulation
        env.run(until=replication_length)

        # Collect results
        entity_results = [stat.to_dict(replication_length) for stat in self.entity_stats.values()]
        resource_results = [stat.to_dict(replication_length) for stat in self.resource_stats.values()]
        queue_results = [stat.to_dict(replication_length) for stat in self.queue_stats.values()]

        return {
            'replication': replication,
            'entities': entity_results,
            'resources': resource_results,
            'queues': queue_results,
        }

    def _create_process(self, ctx: dict, node: dict, batch_stores: dict) -> simpy.events.ProcessGenerator:
        env: simpy.Environment = ctx['env']
        config = node['config']
        node_id = node['id']
        entity_type = config.get('entityType', 'Entity 1')
        tba_dist = config.get('timeBetweenArrivals', {'type': 'Constant', 'value': 10})
        entities_per = int(config.get('entitiesPerArrival', 1))
        max_arrivals = int(config.get('maxArrivals', -1))
        first_creation = float(config.get('firstCreation', 0))

        # Wait for first creation time
        yield env.timeout(max(0, first_creation))

        arrivals = 0
        while max_arrivals < 0 or arrivals < max_arrivals:
            if env.now >= ctx['replication_length']:
                break

            for _ in range(entities_per):
                entity = Entity(
                    entity_id=self._new_entity_id(),
                    entity_type=entity_type,
                    create_time=env.now,
                )
                self._log(env.now, entity.entity_id, 'arrive', node_id)

                # Track entity stats
                if entity_type not in self.entity_stats:
                    stat = EntityStatCollector(entity_type)
                    stat.start(0, ctx['warmup'])
                    self.entity_stats[entity_type] = stat
                self.entity_stats[entity_type].entity_created(env.now)

                # Spawn entity process
                successors = self._get_successors(node_id)
                if successors:
                    env.process(self._entity_process(ctx, entity, successors[0], batch_stores))

            arrivals += 1

            # Sample inter-arrival time
            iat = self._sample_dist(tba_dist)
            if iat <= 0:
                iat = 0  # Back-to-back arrivals
            yield env.timeout(iat)

    def _entity_process(
        self, ctx: dict, entity: Entity, node_id: str, batch_stores: dict
    ) -> simpy.events.ProcessGenerator:
        env: simpy.Environment = ctx['env']

        # Find the node
        node = None
        for n in self.model.get('nodes', []):
            if n['id'] == node_id:
                node = n
                break

        if node is None:
            return

        node_type = node['type']
        config = node['config']

        if node_type == 'Create':
            # Shouldn't route back to Create, skip
            return

        elif node_type == 'Process':
            yield from self._process_module(ctx, entity, node, batch_stores)

        elif node_type == 'Decide':
            yield from self._decide_module(ctx, entity, node, batch_stores)

        elif node_type == 'Batch':
            yield from self._batch_module(ctx, entity, node, batch_stores)

        elif node_type == 'Separate':
            yield from self._separate_module(ctx, entity, node, batch_stores)

        elif node_type == 'Assign':
            yield from self._assign_module(ctx, entity, node, batch_stores)

        elif node_type == 'Record':
            yield from self._record_module(ctx, entity, node, batch_stores)

        elif node_type == 'Dispose':
            yield from self._dispose_module(ctx, entity, node)

    def _process_module(
        self, ctx: dict, entity: Entity, node: dict, batch_stores: dict
    ) -> simpy.events.ProcessGenerator:
        env: simpy.Environment = ctx['env']
        config = node['config']
        node_id = node['id']
        action = config.get('action', 'Seize Delay Release')
        resources_config = config.get('resources', [])
        delay_dist = config.get('delay', {'type': 'Constant', 'value': 0})
        q_name = f"{config['name']}.Queue"

        need_seize = 'Seize' in action
        need_release = 'Release' in action
        need_delay = 'Delay' in action

        seized: list[tuple[simpy.Resource, simpy.resources.resource.Request]] = []

        if need_seize:
            # Seize all required resources
            for r_config in resources_config:
                r_name = r_config.get('resourceName', '')
                qty = int(r_config.get('quantity', 1))
                resource = ctx['resources'].get(r_name)
                if resource is None:
                    continue

                # Update queue stats before seizing
                q_len = len(resource.queue)
                if q_name in self.queue_stats:
                    self.queue_stats[q_name].entity_joined(env.now, q_len + 1)

                queue_enter_time = env.now
                self._log(env.now, entity.entity_id, 'queue', node_id, {'resource': r_name})

                req = resource.request()
                yield req

                wait_dur = env.now - queue_enter_time
                entity.wait_time += wait_dur

                if q_name in self.queue_stats:
                    q_len_now = len(resource.queue)
                    self.queue_stats[q_name].entity_left(env.now, wait_dur, q_len_now)

                busy_count = resource.capacity - resource.capacity + (resource.capacity - len(resource.put_queue))
                # Count how many are actually in use
                in_use = resource.count
                r_stat = self.resource_stats.get(r_name)
                if r_stat:
                    r_stat.seize(env.now, in_use)

                self._log(env.now, entity.entity_id, 'seize', node_id, {'resource': r_name})
                seized.append((resource, req))

        if need_delay and delay_dist:
            delay = self._sample_dist(delay_dist)
            allocation = config.get('allocation', 'Value Added')
            self._log(env.now, entity.entity_id, 'delay_start', node_id)
            yield env.timeout(delay)
            self._log(env.now, entity.entity_id, 'delay_end', node_id)

            if allocation == 'Value Added':
                entity.va_time += delay
            elif allocation == 'Non-Value Added':
                entity.nva_time += delay
            else:
                entity.transfer_time += delay

        if need_release:
            for resource, req in seized:
                r_name = None
                for r_config in resources_config:
                    r_name_check = r_config.get('resourceName', '')
                    if ctx['resources'].get(r_name_check) is resource:
                        r_name = r_name_check
                        break

                resource.release(req)
                in_use = resource.count
                r_stat = self.resource_stats.get(r_name or '')
                if r_stat:
                    r_stat.release(env.now, in_use)
                self._log(env.now, entity.entity_id, 'release', node_id)

        # Route to successor
        successors = self._get_successors(node_id)
        if successors:
            env.process(self._entity_process(ctx, entity, successors[0], batch_stores))

    def _decide_module(
        self, ctx: dict, entity: Entity, node: dict, batch_stores: dict
    ) -> simpy.events.ProcessGenerator:
        env: simpy.Environment = ctx['env']
        config = node['config']
        node_id = node['id']
        decide_type = config.get('type', '2-Way by Chance')

        yield env.timeout(0)  # Zero-delay

        if decide_type == '2-Way by Chance':
            pct_true = float(config.get('percentTrue', 50)) / 100.0
            if self.rng.random() < pct_true:
                successors = self._get_successors(node_id, 'true')
                self._log(env.now, entity.entity_id, 'decide_true', node_id)
            else:
                successors = self._get_successors(node_id, 'false')
                self._log(env.now, entity.entity_id, 'decide_false', node_id)

        elif decide_type == '2-Way by Condition':
            condition = config.get('condition', '1')
            # Simple condition eval (extend with expression parser later)
            try:
                result = bool(eval(condition, {'__builtins__': {}},
                                   {k: v for k, v in entity.attributes.items()}))
            except Exception:
                result = True
            successors = self._get_successors(node_id, 'true' if result else 'false')
            self._log(env.now, entity.entity_id, f'decide_{"true" if result else "false"}', node_id)

        elif decide_type in ('N-Way by Chance', 'N-Way by Condition'):
            outputs = config.get('outputs', [])
            if not outputs:
                successors = self._get_successors(node_id)
            else:
                # For N-Way by Chance, pick based on cumulative probabilities
                if decide_type == 'N-Way by Chance':
                    probs = []
                    for o in outputs:
                        try:
                            probs.append(float(o.get('value', 0)) / 100.0)
                        except (ValueError, TypeError):
                            probs.append(0)
                    total = sum(probs)
                    if total > 0:
                        probs = [p / total for p in probs]
                    r = self.rng.random()
                    cumulative = 0
                    chosen = 0
                    for i, p in enumerate(probs):
                        cumulative += p
                        if r < cumulative:
                            chosen = i
                            break
                    # Get successors by output label (handle)
                    successors = self._get_successors(node_id, str(chosen))
                    if not successors:
                        successors = self._get_successors(node_id)
                else:
                    successors = self._get_successors(node_id)
        else:
            successors = self._get_successors(node_id)

        for successor_id in successors:
            env.process(self._entity_process(ctx, entity, successor_id, batch_stores))

    def _batch_module(
        self, ctx: dict, entity: Entity, node: dict, batch_stores: dict
    ) -> simpy.events.ProcessGenerator:
        env: simpy.Environment = ctx['env']
        config = node['config']
        node_id = node['id']

        try:
            batch_size = int(config.get('batchSize', 2))
        except (ValueError, TypeError):
            batch_size = 2

        yield env.timeout(0)

        if node_id not in batch_stores:
            batch_stores[node_id] = []

        batch_stores[node_id].append(entity)
        self._log(env.now, entity.entity_id, 'batch_wait', node_id,
                  {'waiting': len(batch_stores[node_id]), 'required': batch_size})

        # Wait until we have enough entities
        while len(batch_stores[node_id]) < batch_size:
            yield env.timeout(0.001)  # Tiny sleep to let other processes run
            if env.now >= ctx['replication_length']:
                return

        # First entity to complete the batch becomes the representative
        if len(batch_stores[node_id]) >= batch_size and entity is batch_stores[node_id][batch_size - 1]:
            members = batch_stores[node_id][:batch_size]
            batch_stores[node_id] = batch_stores[node_id][batch_size:]

            batch_type = config.get('type', 'Permanent')
            representative = Entity(
                entity_id=self._new_entity_id(),
                entity_type=config.get('representativeEntityType', 'Entity 1'),
                create_time=env.now,
                batch_members=members if batch_type == 'Temporary' else [],
                is_representative=True,
            )
            self._log(env.now, representative.entity_id, 'batch_complete', node_id,
                      {'memberCount': len(members)})

            successors = self._get_successors(node_id)
            for successor_id in successors:
                env.process(self._entity_process(ctx, representative, successor_id, batch_stores))

    def _separate_module(
        self, ctx: dict, entity: Entity, node: dict, batch_stores: dict
    ) -> simpy.events.ProcessGenerator:
        env: simpy.Environment = ctx['env']
        config = node['config']
        node_id = node['id']
        sep_type = config.get('type', 'Duplicate Original')

        yield env.timeout(0)

        if sep_type == 'Split Existing Batch':
            # Release the batch members
            members = entity.batch_members if entity.batch_members else [entity]
            for member in members:
                successors = self._get_successors(node_id, 'original')
                if not successors:
                    successors = self._get_successors(node_id)
                for s in successors:
                    env.process(self._entity_process(ctx, member, s, batch_stores))
                self._log(env.now, member.entity_id, 'separate', node_id)
        else:
            # Duplicate: original + N copies
            try:
                num_dupes = int(config.get('numDuplicates', 1))
            except (ValueError, TypeError):
                num_dupes = 1

            original_successors = self._get_successors(node_id, 'original')
            if not original_successors:
                original_successors = self._get_successors(node_id)
            for s in original_successors:
                env.process(self._entity_process(ctx, entity, s, batch_stores))

            dup_successors = self._get_successors(node_id, 'duplicate')
            if not dup_successors:
                dup_successors = self._get_successors(node_id)
            for _ in range(num_dupes):
                dupe = Entity(
                    entity_id=self._new_entity_id(),
                    entity_type=entity.entity_type,
                    create_time=env.now,
                    attributes=dict(entity.attributes),
                )
                for s in dup_successors:
                    env.process(self._entity_process(ctx, dupe, s, batch_stores))
                self._log(env.now, dupe.entity_id, 'duplicate', node_id)

    def _assign_module(
        self, ctx: dict, entity: Entity, node: dict, batch_stores: dict
    ) -> simpy.events.ProcessGenerator:
        env: simpy.Environment = ctx['env']
        config = node['config']
        node_id = node['id']

        yield env.timeout(0)

        for assignment in config.get('assignments', []):
            assign_type = assignment.get('type', 'Attribute')
            value_expr = assignment.get('value', '0')
            try:
                value = float(eval(value_expr, {'__builtins__': {}},
                                   {**entity.attributes, **ctx['variables']}))
            except Exception:
                value = 0.0

            if assign_type == 'Attribute':
                attr_name = assignment.get('attributeName', '')
                if attr_name:
                    entity.attributes[attr_name] = value
            elif assign_type == 'Variable':
                var_name = assignment.get('variableName', '')
                if var_name:
                    ctx['variables'][var_name] = value

        self._log(env.now, entity.entity_id, 'assign', node_id)

        successors = self._get_successors(node_id)
        for successor_id in successors:
            env.process(self._entity_process(ctx, entity, successor_id, batch_stores))

    def _record_module(
        self, ctx: dict, entity: Entity, node: dict, batch_stores: dict
    ) -> simpy.events.ProcessGenerator:
        env: simpy.Environment = ctx['env']
        config = node['config']
        node_id = node['id']
        record_type = config.get('type', 'Count')

        yield env.timeout(0)

        if record_type == 'Count':
            counter_name = config.get('counterName', 'Counter 1')
            if counter_name not in self.counters:
                self.counters[counter_name] = CounterStat(counter_name)
            self.counters[counter_name].increment()

        elif record_type in ('Time Interval', 'Time Between'):
            attr = config.get('attribute', '')
            tally_name = config.get('tallyName', 'Tally 1')
            if tally_name not in self.tallies:
                t = TallyStat(tally_name)
                t.start(ctx['warmup'])
                self.tallies[tally_name] = t
            if record_type == 'Time Interval' and attr:
                ref_time = entity.attributes.get(attr, entity.create_time)
                self.tallies[tally_name].record(env.now - ref_time, env.now)
            elif record_type == 'Time Between':
                # Time between successive entity arrivals at this module
                # Store last time in a dict
                pass

        elif record_type == 'Expression':
            value_expr = config.get('value', '0')
            tally_name = config.get('tallyName', 'Tally 1')
            if tally_name not in self.tallies:
                t = TallyStat(tally_name)
                t.start(ctx['warmup'])
                self.tallies[tally_name] = t
            try:
                val = float(eval(value_expr, {'__builtins__': {}},
                                 {**entity.attributes, **ctx['variables']}))
            except Exception:
                val = 0.0
            self.tallies[tally_name].record(val, env.now)

        self._log(env.now, entity.entity_id, 'record', node_id)

        successors = self._get_successors(node_id)
        for successor_id in successors:
            env.process(self._entity_process(ctx, entity, successor_id, batch_stores))

    def _dispose_module(
        self, ctx: dict, entity: Entity, node: dict
    ) -> simpy.events.ProcessGenerator:
        env: simpy.Environment = ctx['env']
        node_id = node['id']

        yield env.timeout(0)

        total_time = env.now - entity.create_time
        stat = self.entity_stats.get(entity.entity_type)
        if stat:
            stat.entity_disposed(env.now, {
                'total': total_time,
                'wait': entity.wait_time,
                'va': entity.va_time,
                'nva': entity.nva_time,
            })

        self._log(env.now, entity.entity_id, 'depart', node_id)

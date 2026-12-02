import { ViewportPortal } from '@xyflow/react';
import { useAnimStore } from './animStore';
import { travelProgress, type AnimEntity, type AnimResource } from './playback';
import { useModelStore } from '../store/modelStore';
import { useRunStore } from '../store/runStore';
import { EntityPicture } from './pictures';
import { nodeSize } from '../modules/exits';
import { conveyorRoute, conveyorStations, pointAlong, stationNodeIds, transferPaths, type Point } from './paths';
import type { ArenaNode, EntityData, ProcessResourceEntry } from '../modules/types';
import { levelOf, shownAt } from '../modules/submodels';

// Arena-style run animation drawn in canvas coordinates: queue lines above
// modules, entities in service inside them, entities moving between stations,
// Create / Dispose counters and resource states (idle / busy / failed / inactive).
// While paused (Step), the module and entity of the last move are highlighted.
// Conveyor segments and transporter distances are drawn between their Station
// modules; transporter units (Truck pictures) park at stations and move along them.
// Only the level shown is animated (Top-Level or an open Submodel): moves to or
// from a module inside a submodel go to the Submodel's shape on this level.

const PALETTE = ['#1f77b4', '#d62728', '#2ca02c', '#9467bd', '#ff7f0e', '#17becf', '#8c564b', '#e377c2'];
const MAX_QUEUE = 10;
const MAX_SERVICE = 5;
const GAP = 15;
/** Distance between transporter units parked at the same station. */
const VEHICLE_GAP = 36;

const STATE_COLORS: Record<string, string> = {
  idle: '#ffffff', busy: '#43a047', failed: '#e53935', inactive: '#bdbdbd', seize: '#1e88e5',
};

function resourceColor(r: AnimResource | undefined): { fill: string; label: string } {
  if (!r) return { fill: '#ffffff', label: 'idle' };
  if (r.state && r.stateKind && STATE_COLORS[r.stateKind]) return { fill: STATE_COLORS[r.stateKind], label: r.stateKind };
  if (r.failed) return { fill: '#e53935', label: 'failed' };
  if (r.capacity === 0) return { fill: '#bdbdbd', label: 'inactive' };
  if (r.busy > 0) return { fill: '#43a047', label: 'busy' };
  return { fill: '#ffffff', label: 'idle' };
}

export default function AnimationLayer() {
  const snapshot = useAnimStore(s => s.snapshot);
  const model = useModelStore(s => s.model);
  const level = useModelStore(s => s.currentSubmodel);
  const nodes = model.nodes.filter(n => levelOf(n) === level);
  const entityTypes = model.dataModules.entities;
  const paused = useRunStore(s => s.status === 'paused');
  if (!snapshot) return null;
  const stepEntities = new Set(paused ? snapshot.lastEvents.map(e => e.entityId) : []);
  const stepModules = new Set(paused ? snapshot.lastEvents.map(e => e.moduleId) : []);

  const byId = new Map<string, ArenaNode>(nodes.map(n => [n.id, n]));
  const allById = new Map<string, ArenaNode>(model.nodes.map(n => [n.id, n]));
  /** The node on this level that shows a module: itself or the Submodel it is in. */
  const shown = (id: string): ArenaNode | undefined => {
    const s = shownAt(model, id, level, allById);
    return s ? byId.get(s) : undefined;
  };
  const typeIndex = new Map<string, EntityData>(entityTypes.map(e => [e.name, e]));
  const colors = new Map<string, string>();
  const colorOf = (type: string) => {
    if (!colors.has(type)) {
      const i = entityTypes.findIndex(e => e.name === type);
      colors.set(type, PALETTE[(i >= 0 ? i : colors.size + entityTypes.length) % PALETTE.length]);
    }
    return colors.get(type)!;
  };
  const pictureOf = (e: AnimEntity) => e.picture || typeIndex.get(e.type)?.initialPicture || 'Ball';
  const entities = new Map<string, AnimEntity>(snapshot.entities.map(e => [e.id, e]));
  const center = (n: ArenaNode) => {
    const sz = nodeSize(n);
    return { x: n.position.x + sz.width / 2, y: n.position.y + sz.height / 2 };
  };

  const stations = stationNodeIds(model);
  const stationPoint = (name: string): Point | null => {
    const n = shown(stations[name.toLowerCase()]);
    return n ? center(n) : null;
  };
  const paths = transferPaths(model);
  /** Points an entity passes while travelling (along the conveyor's segments for Convey). */
  const travelPoints = (t: NonNullable<AnimEntity['travel']>): Point[] => {
    const a = shown(t.from), b = shown(t.to);
    if (!a || !b || a === b) return [];
    const inside = a.id !== t.from || b.id !== t.to;
    if (t.conveyor && !inside) {
      const stationOf = (id: string) => Object.keys(stations).find(k => stations[k] === id) ?? '';
      const route = conveyorRoute(conveyorStations(model, t.conveyor), stationOf(t.from), stationOf(t.to));
      const pts = route.map(stationPoint);
      if (pts.length >= 2 && pts.every(Boolean)) return pts as Point[];
    }
    return [center(a), center(b)];
  };
  const isMoving = (v: (typeof snapshot.vehicles)[number]) => !!v.travel && snapshot.time < v.travel.end;
  const parkedCount = new Map<string, number>();
  const parkKey = (v: (typeof snapshot.vehicles)[number]) => shown(v.at)?.id ?? v.at;
  for (const v of snapshot.vehicles) if (!isMoving(v)) parkedCount.set(parkKey(v), (parkedCount.get(parkKey(v)) ?? 0) + 1);
  const parkedAt = new Map<string, number>();

  const glyph = (id: string, x: number, y: number) => {
    const e = entities.get(id);
    if (!e) return null;
    return <EntityPicture key={id} x={x} y={y} color={colorOf(e.type)} picture={pictureOf(e)} highlight={stepEntities.has(id)} />;
  };

  return (
    <ViewportPortal>
      <svg data-testid="animation-layer" width={1} height={1}
        style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible', pointerEvents: 'none', zIndex: 5 }}>
        {/* Conveyor segments (thick) and transporter distances (dashed) between Station modules. */}
        {paths.map(p => {
          const a = stationPoint(p.from), b = stationPoint(p.to);
          if (!a || !b || (a.x === b.x && a.y === b.y)) return null;
          return p.kind === 'conveyor' ? (
            <g key={p.key} data-testid={`path-conveyor-${p.name}`}>
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#6d6d6d" strokeOpacity={0.35} strokeWidth={7} strokeLinecap="round" />
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#555" strokeWidth={0.8} strokeDasharray="2 3" />
            </g>
          ) : (
            <line key={p.key} data-testid={`path-distance-${p.name}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y}
              stroke="#8a6d3b" strokeWidth={1.2} strokeDasharray="5 4" />
          );
        })}

        {/* Transporter units: parked at a station (side by side) or moving between two. */}
        {snapshot.vehicles.map(v => {
          const at = shown(v.at);
          if (!at) return null;
          let pos: Point;
          const moving = isMoving(v);
          if (moving) {
            const a = shown(v.travel!.from);
            pos = a ? pointAlong([center(a), center(at)], travelProgress(v, snapshot.time)) : center(at);
          } else {
            const k = parkedAt.get(at.id) ?? 0;
            parkedAt.set(at.id, k + 1);
            const c = center(at);
            pos = { x: c.x + (k - ((parkedCount.get(at.id) ?? 1) - 1) / 2) * VEHICLE_GAP, y: c.y };
          }
          const state = moving ? (v.loaded ? 'loaded' : 'moving') : 'parked';
          return (
            <g key={`v-${v.key}`} data-testid={`vehicle-${v.key}`} data-state={state}>
              <EntityPicture x={pos.x} y={pos.y + 12} color="#5a5a5a" picture="Truck" />
              <text x={pos.x} y={pos.y + 25} fontSize={6.5} textAnchor="middle" fill="#333">{v.transporter} {v.unit}</text>
            </g>
          );
        })}

        {/* Step: the module of the last move. */}
        {[...stepModules].map(mid => {
          const n = shown(mid);
          if (!n) return null;
          const sz = nodeSize(n);
          return <rect key={`h-${mid}`} data-testid={`step-module-${mid}`} x={n.position.x - 4} y={n.position.y - 4}
            width={sz.width + 8} height={sz.height + 8} rx={4} fill="none" stroke="#ff8c00" strokeWidth={2.5} strokeDasharray="6 3" />;
        })}

        {/* Queues: a line of waiting entities above the module, the first one on the right. */}
        {Object.entries(snapshot.queues).map(([mid, ids]) => {
          const n = byId.get(mid);
          if (!n) return null;
          const sz = nodeSize(n);
          const right = n.position.x + sz.width - 6;
          const y = n.position.y - 11;
          return (
            <g key={`q-${mid}`} data-testid={`queue-${mid}`} data-count={ids.length}>
              <line x1={right + 6} y1={y + 8} x2={right - MAX_QUEUE * GAP} y2={y + 8} stroke="#888" strokeWidth={0.8} />
              {ids.slice(0, MAX_QUEUE).map((id, k) => glyph(id, right - k * GAP, y))}
              {ids.length > MAX_QUEUE && (
                <text x={right - MAX_QUEUE * GAP - 4} y={y + 3} fontSize={8} textAnchor="end" fill="#333">+{ids.length - MAX_QUEUE}</text>
              )}
            </g>
          );
        })}

        {/* Entities in service / in a delay, inside the module. */}
        {Object.entries(snapshot.inService).map(([mid, ids]) => {
          const n = byId.get(mid);
          if (!n) return null;
          const sz = nodeSize(n);
          const y = n.position.y + sz.height - 10;
          return (
            <g key={`s-${mid}`} data-testid={`service-${mid}`} data-count={ids.length}>
              {ids.slice(0, MAX_SERVICE).map((id, k) => glyph(id, n.position.x + 10 + k * GAP, y))}
              {ids.length > MAX_SERVICE && (
                <text x={n.position.x + 4 + MAX_SERVICE * GAP} y={y + 3} fontSize={8} fill="#333">+{ids.length - MAX_SERVICE}</text>
              )}
            </g>
          );
        })}

        {/* Entities moving between stations (Route / Transport / Convey). */}
        {snapshot.entities.filter(e => e.phase === 'travel' && e.travel).map(e => {
          const pts = travelPoints(e.travel!);
          if (pts.length < 2) return null;
          const pos = pointAlong(pts, travelProgress(e, snapshot.time));
          return (
            <g key={`t-${e.id}`} data-testid="travelling-entity">
              <EntityPicture x={pos.x} y={pos.y} color={colorOf(e.type)} picture={pictureOf(e)}
                highlight={stepEntities.has(e.id)} />
            </g>
          );
        })}

        {/* Counters under Create and Dispose. */}
        {nodes.filter(n => n.type === 'Create' || n.type === 'Dispose').map(n => {
          const count = n.type === 'Create' ? snapshot.created[n.id] ?? 0 : snapshot.disposed[n.id] ?? 0;
          const sz = nodeSize(n);
          return (
            <text key={`c-${n.id}`} data-testid={`counter-${n.id}`} x={n.position.x + sz.width / 2} y={n.position.y + sz.height + 12}
              fontSize={10} textAnchor="middle" fill="#1a3a6e" fontWeight="bold">{count}</text>
          );
        })}

        {/* Resource states under the modules that seize them. */}
        {nodes.filter(n => n.type === 'Process' || n.type === 'Seize').map(n => {
          const list = ((n.config as unknown as { resources?: ProcessResourceEntry[]; action?: string }).resources ?? []);
          const action = (n.config as unknown as { action?: string }).action;
          if (n.type === 'Process' && action === 'Delay') return null;
          const sz = nodeSize(n);
          return list.map((r, k) => {
            const st = snapshot.resources[r.resourceName];
            const c = resourceColor(st);
            const x = n.position.x + k * 52;
            const y = n.position.y + sz.height + 4;
            const cap = st ? (Number.isFinite(st.capacity) ? st.capacity : '∞') : '?';
            return (
              <g key={`r-${n.id}-${k}`} data-testid={`resource-${r.resourceName}`} data-state={c.label} data-named-state={st?.state}>
                <rect x={x} y={y} width={12} height={10} fill={c.fill} stroke="#333" strokeWidth={0.8} />
                <text x={x + 15} y={y + 8} fontSize={8} fill="#222">{r.resourceName} {st ? `${st.busy}/${cap}` : ''}</text>
                {st?.state && <text x={x} y={y + 19} fontSize={7.5} fill="#333" fontStyle="italic">{st.state}</text>}
              </g>
            );
          });
        })}
      </svg>
    </ViewportPortal>
  );
}

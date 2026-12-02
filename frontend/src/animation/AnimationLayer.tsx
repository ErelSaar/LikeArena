import { ViewportPortal } from '@xyflow/react';
import { useAnimStore } from './animStore';
import { travelProgress, type AnimEntity } from './playback';
import { useModelStore } from '../store/modelStore';
import { nodeSize } from '../modules/exits';
import type { ArenaNode, EntityData, ProcessResourceEntry } from '../modules/types';

// Arena-style run animation drawn in canvas coordinates: queue lines above
// modules, entities in service inside them, entities moving between stations,
// Create / Dispose counters and resource states (idle / busy / failed / inactive).

const PALETTE = ['#1f77b4', '#d62728', '#2ca02c', '#9467bd', '#ff7f0e', '#17becf', '#8c564b', '#e377c2'];
const MAX_QUEUE = 14;
const MAX_SERVICE = 8;
const GAP = 9;

function Glyph({ x, y, color, picture }: { x: number; y: number; color: string; picture: string }) {
  switch (picture) {
    case 'Box':
      return <rect x={x - 3.5} y={y - 3.5} width={7} height={7} fill={color} stroke="#222" strokeWidth={0.6} />;
    case 'Report':
      return <rect x={x - 3} y={y - 4} width={6} height={8} fill="white" stroke={color} strokeWidth={1.4} />;
    case 'Truck':
      return <rect x={x - 5} y={y - 3} width={10} height={6} rx={2} fill={color} stroke="#222" strokeWidth={0.6} />;
    case 'Widget':
      return <polygon points={`${x},${y - 4.5} ${x + 4.5},${y} ${x},${y + 4.5} ${x - 4.5},${y}`} fill={color} stroke="#222" strokeWidth={0.6} />;
    case 'Person':
      return (
        <g>
          <circle cx={x} cy={y - 2.5} r={2} fill={color} />
          <rect x={x - 2.5} y={y - 0.5} width={5} height={5} rx={2} fill={color} />
        </g>
      );
    default:
      return <circle cx={x} cy={y} r={3.5} fill={color} stroke="#222" strokeWidth={0.6} />;
  }
}

function resourceColor(r: { busy: number; capacity: number; failed: boolean } | undefined): { fill: string; label: string } {
  if (!r) return { fill: '#ffffff', label: 'idle' };
  if (r.failed) return { fill: '#e53935', label: 'failed' };
  if (r.capacity === 0) return { fill: '#bdbdbd', label: 'inactive' };
  if (r.busy > 0) return { fill: '#43a047', label: 'busy' };
  return { fill: '#ffffff', label: 'idle' };
}

export default function AnimationLayer() {
  const snapshot = useAnimStore(s => s.snapshot);
  const nodes = useModelStore(s => s.model.nodes);
  const entityTypes = useModelStore(s => s.model.dataModules.entities);
  if (!snapshot) return null;

  const byId = new Map<string, ArenaNode>(nodes.map(n => [n.id, n]));
  const typeIndex = new Map<string, EntityData>(entityTypes.map(e => [e.name, e]));
  const colors = new Map<string, string>();
  const colorOf = (type: string) => {
    if (!colors.has(type)) {
      const i = entityTypes.findIndex(e => e.name === type);
      colors.set(type, PALETTE[(i >= 0 ? i : colors.size + entityTypes.length) % PALETTE.length]);
    }
    return colors.get(type)!;
  };
  const pictureOf = (type: string) => typeIndex.get(type)?.initialPicture ?? 'Ball';
  const entities = new Map<string, AnimEntity>(snapshot.entities.map(e => [e.id, e]));
  const center = (n: ArenaNode) => {
    const sz = nodeSize(n);
    return { x: n.position.x + sz.width / 2, y: n.position.y + sz.height / 2 };
  };

  const glyph = (id: string, x: number, y: number) => {
    const e = entities.get(id);
    if (!e) return null;
    return <Glyph key={id} x={x} y={y} color={colorOf(e.type)} picture={pictureOf(e.type)} />;
  };

  return (
    <ViewportPortal>
      <svg data-testid="animation-layer" width={1} height={1}
        style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible', pointerEvents: 'none', zIndex: 5 }}>
        {/* Queues: a line of waiting entities above the module, the first one on the right. */}
        {Object.entries(snapshot.queues).map(([mid, ids]) => {
          const n = byId.get(mid);
          if (!n) return null;
          const sz = nodeSize(n);
          const right = n.position.x + sz.width - 6;
          const y = n.position.y - 9;
          return (
            <g key={`q-${mid}`} data-testid={`queue-${mid}`} data-count={ids.length}>
              <line x1={right + 4} y1={y + 6} x2={right - MAX_QUEUE * GAP} y2={y + 6} stroke="#888" strokeWidth={0.8} />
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
          const y = n.position.y + sz.height - 8;
          return (
            <g key={`s-${mid}`} data-testid={`service-${mid}`} data-count={ids.length}>
              {ids.slice(0, MAX_SERVICE).map((id, k) => glyph(id, n.position.x + 8 + k * GAP, y))}
              {ids.length > MAX_SERVICE && (
                <text x={n.position.x + 8 + MAX_SERVICE * GAP} y={y + 3} fontSize={8} fill="#333">+{ids.length - MAX_SERVICE}</text>
              )}
            </g>
          );
        })}

        {/* Entities moving between stations (Route / Transport / Convey). */}
        {snapshot.entities.filter(e => e.phase === 'travel' && e.travel).map(e => {
          const a = byId.get(e.travel!.from);
          const b = byId.get(e.travel!.to);
          if (!a || !b) return null;
          const p = travelProgress(e, snapshot.time);
          const ca = center(a), cb = center(b);
          return (
            <g key={`t-${e.id}`} data-testid="travelling-entity">
              <Glyph x={ca.x + (cb.x - ca.x) * p} y={ca.y + (cb.y - ca.y) * p} color={colorOf(e.type)} picture={pictureOf(e.type)} />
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
              <g key={`r-${n.id}-${k}`} data-testid={`resource-${r.resourceName}`} data-state={c.label}>
                <rect x={x} y={y} width={12} height={10} fill={c.fill} stroke="#333" strokeWidth={0.8} />
                <text x={x + 15} y={y + 8} fontSize={8} fill="#222">{r.resourceName} {st ? `${st.busy}/${cap}` : ''}</text>
              </g>
            );
          });
        })}
      </svg>
    </ViewportPortal>
  );
}

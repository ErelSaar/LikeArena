import { useEffect } from 'react';
import { Handle, Position, useUpdateNodeInternals } from '@xyflow/react';
import type { NodeProps } from '@xyflow/react';
import type { ModuleConfig, ModuleType } from '../../modules/types';
import { entriesOf, exitsOf } from '../../modules/exits';

// Advanced Transfer / Advanced Process modules. Route, Transport and Convey
// have no exit point: the entity continues at the destination Station module.
const STYLE: Record<string, { fill: string; stroke: string }> = {
  transfer: { fill: '#d7ecd2', stroke: '#2f6b2a' },
  process: { fill: '#f3e1c4', stroke: '#8a5a12' },
};

const PROCESS_TYPES = new Set(['ReadWrite', 'Hold', 'Signal', 'Seize', 'Delay', 'Release', 'Match']);

export default function TransferNode({ id, type, data, selected }: NodeProps) {
  const config = data.config as ModuleConfig & { stationName?: string; transporterName?: string; conveyorName?: string };
  const t = type as ModuleType;
  const style = PROCESS_TYPES.has(t) ? STYLE.process : STYLE.transfer;
  const name = config?.name ?? t;
  const detail = t === 'Station' ? config.stationName : config.transporterName || config.conveyorName || '';
  const exits = exitsOf({ type: t, config });
  const entries = entriesOf({ type: t, config });
  const W = 100, H = Math.max(60, 16 * Math.max(exits.length, entries.length) + 12);
  const isStation = t === 'Station';
  const updateNodeInternals = useUpdateNodeInternals();
  const handleKey = `${entries.length}/${exits.length}`;
  useEffect(() => { updateNodeInternals(id); }, [id, handleKey, updateNodeInternals]);

  return (
    <div style={{ position: 'relative', width: W, height: H }}>
      <svg width={W} height={H} style={{ overflow: 'visible' }}>
        {isStation ? (
          <polygon points={`0,0 ${W},0 ${W},${H - 12} ${W / 2},${H} 0,${H - 12}`} fill={style.fill}
            stroke={selected ? '#0078d4' : style.stroke} strokeWidth={selected ? 2 : 1.5} />
        ) : (
          <rect x={0} y={0} width={W} height={H} rx={t === 'Route' || t === 'Transport' || t === 'Convey' ? 14 : 3}
            fill={style.fill} stroke={selected ? '#0078d4' : style.stroke} strokeWidth={selected ? 2 : 1.5} />
        )}
        <text x={W / 2} y={16} textAnchor="middle" fontSize={9} fontFamily="Arial, sans-serif" fill={style.stroke} fontWeight="bold">{t}</text>
        <text x={W / 2} y={32} textAnchor="middle" fontSize={10} fontFamily="Arial, sans-serif" fill="#000">
          {name.length > 13 ? name.slice(0, 12) + '…' : name}
        </text>
        {detail && (
          <text x={W / 2} y={45} textAnchor="middle" fontSize={8} fontFamily="Arial, sans-serif" fill="#444">
            {detail.length > 16 ? detail.slice(0, 15) + '…' : detail}
          </text>
        )}
        {!exits.length && (
          <text x={W - 4} y={H / 2 + 3} textAnchor="end" fontSize={10} fill={style.stroke}>➜</text>
        )}
      </svg>
      {entries.map((en, i) => (
        <Handle key={en.id} type="target" position={Position.Left} id={en.id}
          title={entries.length > 1 ? `Entry ${en.label}` : undefined}
          style={{ top: `${((i + 1) / (entries.length + 1)) * 100}%`, left: -4 }} />
      ))}
      {exits.map((ex, i) => (
        <Handle key={ex.id} type="source" position={Position.Right} id={ex.id}
          title={exits.length > 1 ? `Exit ${ex.label}` : undefined}
          style={{ top: `${((i + 1) / (exits.length + 1)) * 100}%`, right: -4 }} />
      ))}
      {entries.length > 1 && entries.map((en, i) => (
        <div key={`l${en.id}`} style={{ position: 'absolute', left: 4, top: `${((i + 1) / (entries.length + 1)) * 100}%`,
          transform: 'translateY(-50%)', fontSize: 8, color: '#555', pointerEvents: 'none' }}>{en.label}</div>
      ))}
    </div>
  );
}

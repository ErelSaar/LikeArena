import { Handle, Position } from '@xyflow/react';
import type { NodeProps } from '@xyflow/react';
import type { ModuleConfig, ModuleType } from '../../modules/types';
import { exitsOf } from '../../modules/exits';

// Advanced Transfer / Advanced Process modules. Route, Transport and Convey
// have no exit point: the entity continues at the destination Station module.
const STYLE: Record<string, { fill: string; stroke: string }> = {
  transfer: { fill: '#d7ecd2', stroke: '#2f6b2a' },
  process: { fill: '#f3e1c4', stroke: '#8a5a12' },
};

export default function TransferNode({ type, data, selected }: NodeProps) {
  const config = data.config as ModuleConfig & { stationName?: string; transporterName?: string; conveyorName?: string };
  const t = type as ModuleType;
  const style = t === 'ReadWrite' ? STYLE.process : STYLE.transfer;
  const name = config?.name ?? t;
  const detail = t === 'Station' ? config.stationName : config.transporterName || config.conveyorName || '';
  const exits = exitsOf({ type: t, config });
  const W = 100, H = 60;
  const isStation = t === 'Station';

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
      <Handle type="target" position={Position.Left} id="in" style={{ top: '50%', left: -4 }} />
      {exits.map(ex => (
        <Handle key={ex.id} type="source" position={Position.Right} id={ex.id} style={{ top: '50%', right: -4 }} />
      ))}
    </div>
  );
}

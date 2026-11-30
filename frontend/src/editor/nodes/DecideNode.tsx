import { useEffect } from 'react';
import { Handle, Position, useUpdateNodeInternals } from '@xyflow/react';
import type { NodeProps } from '@xyflow/react';
import type { DecideConfig } from '../../modules/types';
import { decideExits, nodeSize } from '../../modules/exits';

// Arena Decide module: diamond. 2-Way: True (right) and False (bottom).
// N-Way: one exit per condition down the right side, Else at the bottom.
export default function DecideNode({ id, data, selected }: NodeProps) {
  const config = data.config as DecideConfig;
  const name = config?.name ?? 'Decide';
  const stroke = selected ? '#0078d4' : '#1a3a6e';
  const strokeWidth = selected ? 2 : 1.5;
  const { width: W, height: H } = nodeSize({ type: 'Decide', config });
  const cx = W / 2, cy = H / 2;
  const exits = decideExits(config);
  const nWay = !config.type?.startsWith('2-Way');
  const side = nWay ? exits.slice(0, -1) : [exits[0]];
  const bottom = exits[exits.length - 1];
  const updateNodeInternals = useUpdateNodeInternals();
  const exitKey = exits.map(e => e.id).join('|');
  // Handles change with the Decide type / number of conditions.
  useEffect(() => { updateNodeInternals(id); }, [id, exitKey, H, updateNodeInternals]);

  return (
    <div style={{ position: 'relative', width: W, height: H }}>
      <svg width={W} height={H} style={{ overflow: 'visible' }}>
        <polygon points={`${cx},0 ${W},${cy} ${cx},${H} 0,${cy}`} fill="#c8d8f0" stroke={stroke} strokeWidth={strokeWidth} />
        <text x={cx} y={cy - 6} textAnchor="middle" fontSize={9} fontFamily="Arial, sans-serif" fill="#1a3a6e" fontWeight="bold">Decide</text>
        <text x={cx} y={cy + 8} textAnchor="middle" fontSize={10} fontFamily="Arial, sans-serif" fill="#000">
          {name.length > 10 ? name.slice(0, 9) + '…' : name}
        </text>
      </svg>

      <Handle type="target" position={Position.Left} id="in" style={{ top: '50%', left: -4 }} />

      {side.map((ex, i) => {
        const top = nWay ? ((i + 1) / (side.length + 1)) * 100 : 50;
        return (
          <div key={ex.id}>
            <Handle type="source" position={Position.Right} id={ex.id} style={{ top: `${top}%`, right: -4 }} />
            <div style={{
              position: 'absolute', left: W + 6, top: `${top}%`, transform: 'translateY(-50%)',
              fontSize: 9, color: '#333', pointerEvents: 'none', whiteSpace: 'nowrap',
            }}>{ex.label}</div>
          </div>
        );
      })}
      <Handle type="source" position={Position.Bottom} id={bottom.id} style={{ bottom: -4, left: '50%' }} />
      <div style={{
        position: 'absolute', bottom: -18, left: '50%', transform: 'translateX(-50%)',
        fontSize: 9, color: '#333', pointerEvents: 'none',
      }}>{bottom.label}</div>
    </div>
  );
}

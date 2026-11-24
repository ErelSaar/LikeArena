import { Handle, Position } from '@xyflow/react';
import type { NodeProps } from '@xyflow/react';
import type { RecordConfig } from '../../modules/types';

// Arena Record module: pentagon pointing right (arrow shape)
export default function RecordNode({ data, selected }: NodeProps) {
  const config = data.config as RecordConfig;
  const name = config?.name ?? 'Record';
  const stroke = selected ? '#0078d4' : '#1a3a6e';
  const strokeWidth = selected ? 2 : 1.5;
  const W = 100, H = 60, tip = 20;

  return (
    <div style={{ position: 'relative', width: W, height: H }}>
      <svg width={W} height={H} style={{ overflow: 'visible' }}>
        {/* Pentagon / right-arrow shape */}
        <polygon
          points={`0,0 ${W - tip},0 ${W},${H / 2} ${W - tip},${H} 0,${H}`}
          fill="#c8d8f0"
          stroke={stroke}
          strokeWidth={strokeWidth}
        />
        <text x={(W - tip) / 2} y={22} textAnchor="middle" fontSize={9} fontFamily="Arial, sans-serif" fill="#1a3a6e" fontWeight="bold">Record</text>
        <text x={(W - tip) / 2} y={40} textAnchor="middle" fontSize={10} fontFamily="Arial, sans-serif" fill="#000">
          {name.length > 12 ? name.slice(0, 11) + '…' : name}
        </text>
      </svg>
      <Handle type="target" position={Position.Left} id="in" style={{ top: '50%', left: -4 }} />
      <Handle type="source" position={Position.Right} id="out" style={{ top: '50%', right: -4 }} />
    </div>
  );
}

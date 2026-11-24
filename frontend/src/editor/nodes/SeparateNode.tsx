import { Handle, Position } from '@xyflow/react';
import type { NodeProps } from '@xyflow/react';
import type { SeparateConfig } from '../../modules/types';

// Arena Separate module: inverted trapezoid (narrow at top)
export default function SeparateNode({ data, selected }: NodeProps) {
  const config = data.config as SeparateConfig;
  const name = config?.name ?? 'Separate';
  const stroke = selected ? '#0078d4' : '#1a3a6e';
  const strokeWidth = selected ? 2 : 1.5;
  const W = 100, H = 60;

  return (
    <div style={{ position: 'relative', width: W, height: H }}>
      <svg width={W} height={H} style={{ overflow: 'visible' }}>
        {/* Inverted trapezoid: narrow at top, wide at bottom */}
        <polygon
          points={`12,0 ${W - 12},0 ${W},${H} 0,${H}`}
          fill="#c8d8f0"
          stroke={stroke}
          strokeWidth={strokeWidth}
        />
        <text x={W / 2} y={22} textAnchor="middle" fontSize={9} fontFamily="Arial, sans-serif" fill="#1a3a6e" fontWeight="bold">Separate</text>
        <text x={W / 2} y={40} textAnchor="middle" fontSize={10} fontFamily="Arial, sans-serif" fill="#000">
          {name.length > 12 ? name.slice(0, 11) + '…' : name}
        </text>
      </svg>
      <Handle type="target" position={Position.Left} id="in" style={{ top: '50%', left: -4 }} />
      {/* Original output: right */}
      <Handle type="source" position={Position.Right} id="original" style={{ top: '50%', right: -4 }} />
      {/* Duplicate output: bottom */}
      <Handle type="source" position={Position.Bottom} id="duplicate" style={{ bottom: -4, left: '50%' }} />
      <div style={{ position: 'absolute', right: -38, top: '50%', transform: 'translateY(-50%)', fontSize: 9, color: '#333', pointerEvents: 'none' }}>Original</div>
      <div style={{ position: 'absolute', bottom: -18, left: '50%', transform: 'translateX(-50%)', fontSize: 9, color: '#333', pointerEvents: 'none' }}>Dup.</div>
    </div>
  );
}

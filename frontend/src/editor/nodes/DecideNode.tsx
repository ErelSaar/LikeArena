import { Handle, Position } from '@xyflow/react';
import type { NodeProps } from '@xyflow/react';
import type { DecideConfig } from '../../modules/types';

// Arena Decide module: diamond shape
export default function DecideNode({ data, selected }: NodeProps) {
  const config = data.config as DecideConfig;
  const name = config?.name ?? 'Decide';
  const stroke = selected ? '#0078d4' : '#1a3a6e';
  const strokeWidth = selected ? 2 : 1.5;
  // Diamond: wider than tall for readability
  const W = 110, H = 70;
  const cx = W / 2, cy = H / 2;

  return (
    <div style={{ position: 'relative', width: W, height: H }}>
      <svg width={W} height={H} style={{ overflow: 'visible' }}>
        <polygon
          points={`${cx},0 ${W},${cy} ${cx},${H} 0,${cy}`}
          fill="#c8d8f0"
          stroke={stroke}
          strokeWidth={strokeWidth}
        />
        <text
          x={cx} y={cy - 6}
          textAnchor="middle"
          fontSize={9}
          fontFamily="Arial, sans-serif"
          fill="#1a3a6e"
          fontWeight="bold"
        >
          Decide
        </text>
        <text
          x={cx} y={cy + 8}
          textAnchor="middle"
          fontSize={10}
          fontFamily="Arial, sans-serif"
          fill="#000"
        >
          {name.length > 10 ? name.slice(0, 9) + '…' : name}
        </text>
      </svg>

      <Handle type="target" position={Position.Left} id="in" style={{ top: '50%', left: -4 }} />
      {/* True output: right */}
      <Handle type="source" position={Position.Right} id="true" style={{ top: '50%', right: -4 }} />
      {/* False output: bottom */}
      <Handle type="source" position={Position.Bottom} id="false" style={{ bottom: -4, left: '50%' }} />

      {/* Branch labels */}
      <div style={{
        position: 'absolute', right: -26, top: '50%', transform: 'translateY(-50%)',
        fontSize: 9, color: '#333', pointerEvents: 'none'
      }}>True</div>
      <div style={{
        position: 'absolute', bottom: -18, left: '50%', transform: 'translateX(-50%)',
        fontSize: 9, color: '#333', pointerEvents: 'none'
      }}>False</div>
    </div>
  );
}

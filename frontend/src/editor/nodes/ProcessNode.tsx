import { Handle, Position } from '@xyflow/react';
import type { NodeProps } from '@xyflow/react';
import type { ProcessConfig } from '../../modules/types';

// Arena Process module: plain rectangle
export default function ProcessNode({ data, selected }: NodeProps) {
  const config = data.config as ProcessConfig;
  const name = config?.name ?? 'Process';
  const stroke = selected ? '#0078d4' : '#1a3a6e';
  const strokeWidth = selected ? 2 : 1.5;

  return (
    <div style={{ position: 'relative', width: 100, height: 60 }}>
      <svg width={100} height={60} style={{ overflow: 'visible' }}>
        <rect
          x={0} y={0} width={100} height={60}
          fill="#c8d8f0"
          stroke={stroke}
          strokeWidth={strokeWidth}
        />
        <text
          x={50} y={22}
          textAnchor="middle"
          fontSize={9}
          fontFamily="Arial, sans-serif"
          fill="#1a3a6e"
          fontWeight="bold"
        >
          Process
        </text>
        <text
          x={50} y={40}
          textAnchor="middle"
          fontSize={10}
          fontFamily="Arial, sans-serif"
          fill="#000"
        >
          {name.length > 12 ? name.slice(0, 11) + '…' : name}
        </text>
      </svg>

      <Handle type="target" position={Position.Left} id="in" style={{ top: '50%', left: -4 }} />
      <Handle type="source" position={Position.Right} id="out" style={{ top: '50%', right: -4 }} />
    </div>
  );
}

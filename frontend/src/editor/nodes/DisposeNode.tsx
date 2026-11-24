import { Handle, Position } from '@xyflow/react';
import type { NodeProps } from '@xyflow/react';
import type { DisposeConfig } from '../../modules/types';

// Arena Dispose module: rectangle with notched bottom-right corner
export default function DisposeNode({ data, selected }: NodeProps) {
  const config = data.config as DisposeConfig;
  const name = config?.name ?? 'Dispose';
  const stroke = selected ? '#0078d4' : '#1a3a6e';
  const strokeWidth = selected ? 2 : 1.5;

  return (
    <div style={{ position: 'relative', width: 100, height: 60 }}>
      <svg width={100} height={60} style={{ overflow: 'visible' }}>
        {/* Notched bottom-right rectangle */}
        <path
          d="M 0 0 L 100 0 L 100 48 L 88 60 L 0 60 Z"
          fill="#c8d8f0"
          stroke={stroke}
          strokeWidth={strokeWidth}
        />
        {/* Notch fold */}
        <path
          d="M 100 48 L 88 48 L 88 60"
          fill="#a0b8e0"
          stroke={stroke}
          strokeWidth={strokeWidth - 0.5}
        />
        <text
          x={48}
          y={22}
          textAnchor="middle"
          fontSize={9}
          fontFamily="Arial, sans-serif"
          fill="#1a3a6e"
          fontWeight="bold"
        >
          Dispose
        </text>
        <text
          x={48}
          y={40}
          textAnchor="middle"
          fontSize={10}
          fontFamily="Arial, sans-serif"
          fill="#000"
        >
          {name.length > 12 ? name.slice(0, 11) + '…' : name}
        </text>
      </svg>

      {/* Input handle only — Dispose has no output */}
      <Handle
        type="target"
        position={Position.Left}
        id="in"
        style={{ top: '50%', left: -4 }}
      />
    </div>
  );
}

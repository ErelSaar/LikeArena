import { Handle, Position } from '@xyflow/react';
import type { NodeProps } from '@xyflow/react';
import type { CreateConfig } from '../../modules/types';

// Arena Create module: rectangle with notched top-left corner (document shape)
export default function CreateNode({ data, selected }: NodeProps) {
  const config = data.config as CreateConfig;
  const name = config?.name ?? 'Create';
  const stroke = selected ? '#0078d4' : '#1a3a6e';
  const strokeWidth = selected ? 2 : 1.5;

  return (
    <div style={{ position: 'relative', width: 100, height: 60 }}>
      <svg width={100} height={60} style={{ overflow: 'visible' }}>
        {/* Notched top-left rectangle (Create shape) */}
        <path
          d="M 12 0 L 100 0 L 100 60 L 0 60 L 0 12 Z"
          fill="#c8d8f0"
          stroke={stroke}
          strokeWidth={strokeWidth}
        />
        {/* Notch fold line */}
        <path
          d="M 0 12 L 12 0 M 0 12 L 12 12 L 12 0"
          fill="#a0b8e0"
          stroke={stroke}
          strokeWidth={strokeWidth - 0.5}
        />
        {/* Module type label */}
        <text
          x={52}
          y={22}
          textAnchor="middle"
          fontSize={9}
          fontFamily="Arial, sans-serif"
          fill="#1a3a6e"
          fontWeight="bold"
        >
          Create
        </text>
        {/* Module name */}
        <text
          x={52}
          y={40}
          textAnchor="middle"
          fontSize={10}
          fontFamily="Arial, sans-serif"
          fill="#000"
        >
          {name.length > 12 ? name.slice(0, 11) + '…' : name}
        </text>
      </svg>

      {/* Output handle only — Create has no input */}
      <Handle
        type="source"
        position={Position.Right}
        id="out"
        style={{ top: '50%', right: -4 }}
      />
    </div>
  );
}

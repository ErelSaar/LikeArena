import { Handle, Position, type NodeProps } from '@xyflow/react';
import type { SubmodelConfig } from '../../modules/types';
import { nodeSize } from '../../modules/exits';

// Arena Submodel shape: a box with a tab, showing the submodel's name and how many
// modules it holds. Double-click opens it. Its entry / exit are for connecting
// to the modules inside (a dialog asks which one).
export default function SubmodelNode({ data, selected }: NodeProps) {
  const config = data.config as SubmodelConfig;
  const count = Number(data.count ?? 0);
  const { width: W, height: H } = nodeSize({ type: 'Submodel', config });
  const stroke = selected ? '#0078d4' : '#4b3f72';
  const name = config.name.length > 15 ? config.name.slice(0, 14) + '…' : config.name;
  return (
    <div style={{ position: 'relative', width: W, height: H }} title="Double-click to open the submodel">
      <svg width={W} height={H} style={{ overflow: 'visible' }}>
        <path d={`M0,8 h36 l6,-8 h${W - 46} q4,0 4,4 v${H - 4} h-${W} z`} fill="#e6e0f5" stroke={stroke} strokeWidth={selected ? 2 : 1.5} />
        <rect x={5} y={13} width={W - 10} height={H - 18} fill="none" stroke={stroke} strokeWidth={0.6} strokeDasharray="3 2" />
        <text x={W / 2} y={27} textAnchor="middle" fontSize={9} fontFamily="Arial, sans-serif" fill="#4b3f72" fontWeight="bold">Submodel</text>
        <text x={W / 2} y={43} textAnchor="middle" fontSize={10} fontFamily="Arial, sans-serif" fill="#000">{name}</text>
        <text x={W / 2} y={57} textAnchor="middle" fontSize={8} fontFamily="Arial, sans-serif" fill="#555">
          {count} module{count === 1 ? '' : 's'}
        </text>
      </svg>
      <Handle type="target" position={Position.Left} id="in" style={{ top: '55%', left: -4 }} />
      <Handle type="source" position={Position.Right} id="out" style={{ top: '55%', right: -4 }} />
    </div>
  );
}

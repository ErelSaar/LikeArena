import { Handle, Position, type NodeProps } from '@xyflow/react';

// Inside a submodel: where a connection leaves the level ("To Dispose 1") or comes
// in from outside ("From Create 1"). Double-click goes to that module.
export default function SubmodelPortNode({ data }: NodeProps) {
  const kind = data.kind as 'to' | 'from';
  const label = String(data.label ?? '');
  return (
    <div data-testid={`submodel-port-${kind}`} title={`${label} — double-click to go there`}
      style={{ position: 'relative', width: 140, minHeight: 22, display: 'flex', alignItems: 'center', fontSize: 9,
        fontFamily: 'Arial, sans-serif', color: '#4b3f72', background: '#f4f1fb', border: '1px dashed #4b3f72',
        borderRadius: kind === 'to' ? '2px 11px 11px 2px' : '11px 2px 2px 11px', padding: '2px 8px', boxSizing: 'border-box',
        cursor: 'pointer' }}>
      {label}
      {kind === 'to'
        ? <Handle type="target" position={Position.Left} id="in" isConnectable={false} style={{ left: -4 }} />
        : <Handle type="source" position={Position.Right} id="out" isConnectable={false} style={{ right: -4 }} />}
    </div>
  );
}

import React, { useState } from 'react';
import type { ModuleType } from '../modules/types';

interface ModuleItem {
  type: ModuleType;
  label: string;
  shape: React.ReactElement;
}

function ModuleIcon({ type }: { type: ModuleType }) {
  const size = 20;
  switch (type) {
    case 'Create':
      return (
        <svg width={size} height={size}>
          <path d="M 4 0 L 20 0 L 20 20 L 0 20 L 0 4 Z" fill="#c8d8f0" stroke="#1a3a6e" strokeWidth={1.2} />
          <path d="M 0 4 L 4 0 L 4 4 Z" fill="#a0b8e0" stroke="#1a3a6e" strokeWidth={0.8} />
        </svg>
      );
    case 'Dispose':
      return (
        <svg width={size} height={size}>
          <path d="M 0 0 L 20 0 L 20 16 L 16 20 L 0 20 Z" fill="#c8d8f0" stroke="#1a3a6e" strokeWidth={1.2} />
          <path d="M 20 16 L 16 16 L 16 20" fill="#a0b8e0" stroke="#1a3a6e" strokeWidth={0.8} />
        </svg>
      );
    case 'Process':
      return (
        <svg width={size} height={size}>
          <rect x={0} y={0} width={20} height={20} fill="#c8d8f0" stroke="#1a3a6e" strokeWidth={1.2} />
        </svg>
      );
    case 'Decide':
      return (
        <svg width={size} height={size}>
          <polygon points="10,0 20,10 10,20 0,10" fill="#c8d8f0" stroke="#1a3a6e" strokeWidth={1.2} />
        </svg>
      );
    case 'Batch':
      return (
        <svg width={size} height={size}>
          <polygon points="0,0 20,0 16,20 4,20" fill="#c8d8f0" stroke="#1a3a6e" strokeWidth={1.2} />
        </svg>
      );
    case 'Separate':
      return (
        <svg width={size} height={size}>
          <polygon points="4,0 16,0 20,20 0,20" fill="#c8d8f0" stroke="#1a3a6e" strokeWidth={1.2} />
        </svg>
      );
    case 'Assign':
      return (
        <svg width={size} height={size}>
          <polygon points="4,0 20,0 16,20 0,20" fill="#c8d8f0" stroke="#1a3a6e" strokeWidth={1.2} />
        </svg>
      );
    case 'Record':
      return (
        <svg width={size} height={size}>
          <polygon points="0,0 16,0 20,10 16,20 0,20" fill="#c8d8f0" stroke="#1a3a6e" strokeWidth={1.2} />
        </svg>
      );
    default:
      return <svg width={size} height={size}><rect x={0} y={0} width={20} height={20} fill="#ddd" stroke="#888" strokeWidth={1} /></svg>;
  }
}

const FLOWCHART_MODULES: ModuleItem[] = [
  { type: 'Create', label: 'Create', shape: <ModuleIcon type="Create" /> },
  { type: 'Dispose', label: 'Dispose', shape: <ModuleIcon type="Dispose" /> },
  { type: 'Process', label: 'Process', shape: <ModuleIcon type="Process" /> },
  { type: 'Decide', label: 'Decide', shape: <ModuleIcon type="Decide" /> },
  { type: 'Batch', label: 'Batch', shape: <ModuleIcon type="Batch" /> },
  { type: 'Separate', label: 'Separate', shape: <ModuleIcon type="Separate" /> },
  { type: 'Assign', label: 'Assign', shape: <ModuleIcon type="Assign" /> },
  { type: 'Record', label: 'Record', shape: <ModuleIcon type="Record" /> },
];

const DATA_MODULES = ['Entity', 'Queue', 'Resource', 'Variable', 'Schedule', 'Set'];

function PanelSection({ title, children, defaultOpen = true }: {
  title: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div>
      <div
        className="panel-section-header"
        onClick={() => setOpen(o => !o)}
        style={{ fontSize: 11 }}
      >
        <span style={{ fontSize: 9, marginRight: 2 }}>{open ? '▼' : '▶'}</span>
        {title}
      </div>
      {open && <div>{children}</div>}
    </div>
  );
}

function DraggableModuleItem({ item }: { item: ModuleItem }) {
  const handleDragStart = (e: React.DragEvent) => {
    e.dataTransfer.setData('application/likarena-module', item.type);
    e.dataTransfer.effectAllowed = 'copy';
  };

  return (
    <div
      className="module-palette-item"
      draggable
      onDragStart={handleDragStart}
      title={`Drag to add ${item.label} module`}
    >
      {item.shape}
      <span style={{ fontSize: 11 }}>{item.label}</span>
    </div>
  );
}

export default function ProjectBar() {
  return (
    <div style={{
      width: '100%',
      height: '100%',
      background: 'var(--chrome-bg)',
      borderRight: '1px solid var(--chrome-border)',
      overflowY: 'auto',
      overflowX: 'hidden',
    }}>
      <PanelSection title="Basic Process">
        {FLOWCHART_MODULES.map(item => (
          <DraggableModuleItem key={item.type} item={item} />
        ))}
      </PanelSection>

      <PanelSection title="Basic Process Data" defaultOpen={false}>
        {DATA_MODULES.map(name => (
          <div
            key={name}
            className="module-palette-item"
            style={{ cursor: 'default' }}
            title={`${name} data module — configure in Spreadsheet View`}
          >
            <svg width={20} height={20}>
              <rect x={1} y={1} width={18} height={18} fill="#f0e8c8" stroke="#8a7a3a" strokeWidth={1.2} />
              <text x={10} y={14} textAnchor="middle" fontSize={8} fill="#8a7a3a" fontFamily="Arial">D</text>
            </svg>
            <span style={{ fontSize: 11 }}>{name}</span>
          </div>
        ))}
      </PanelSection>

      <PanelSection title="Advanced Process" defaultOpen={false}>
        {['Seize', 'Delay', 'Release', 'Hold', 'Signal', 'Match', 'Pickup', 'Dropoff', 'Search', 'Remove', 'Store', 'Unstore'].map(name => (
          <div
            key={name}
            className="module-palette-item"
            style={{ opacity: 0.5, cursor: 'not-allowed' }}
            title={`${name} — coming in Phase 6`}
          >
            <svg width={20} height={20}>
              <rect x={1} y={1} width={18} height={18} fill="#d8d8d8" stroke="#888" strokeWidth={1} />
            </svg>
            <span style={{ fontSize: 11, color: '#888' }}>{name}</span>
          </div>
        ))}
      </PanelSection>

      <PanelSection title="Advanced Transfer" defaultOpen={false}>
        {['Enter', 'Leave', 'Station', 'Route', 'Conveyor', 'Transporter'].map(name => (
          <div
            key={name}
            className="module-palette-item"
            style={{ opacity: 0.5, cursor: 'not-allowed' }}
            title={`${name} — coming in Phase 6`}
          >
            <svg width={20} height={20}>
              <rect x={1} y={1} width={18} height={18} fill="#d8d8d8" stroke="#888" strokeWidth={1} />
            </svg>
            <span style={{ fontSize: 11, color: '#888' }}>{name}</span>
          </div>
        ))}
      </PanelSection>
    </div>
  );
}

import React, { useState } from 'react';
import { useUIStore, type DataTab } from '../store/uiStore';
import { useModelStore } from '../store/modelStore';
import { submodelTree } from '../modules/submodels';
import * as cmd from '../commands';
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
    case 'Station':
      return (
        <svg width={size} height={size}>
          <polygon points="0,0 20,0 20,15 10,20 0,15" fill="#d7ecd2" stroke="#2f6b2a" strokeWidth={1.2} />
        </svg>
      );
    case 'Hold': case 'Signal': case 'Seize': case 'Delay': case 'Release': case 'Match':
      return (
        <svg width={size} height={size}>
          <rect x={1} y={1} width={18} height={18} rx={2} fill="#f3e1c4" stroke="#8a5a12" strokeWidth={1.2} />
          <text x={10} y={14} textAnchor="middle" fontSize={9} fill="#8a5a12" fontFamily="Arial">{type.slice(0, 2)}</text>
        </svg>
      );
    case 'ReadWrite':
      return (
        <svg width={size} height={size}>
          <rect x={1} y={1} width={18} height={18} rx={2} fill="#f3e1c4" stroke="#8a5a12" strokeWidth={1.2} />
          <text x={10} y={14} textAnchor="middle" fontSize={8} fill="#8a5a12" fontFamily="Arial">R/W</text>
        </svg>
      );
    default: {
      const rounded = type === 'Route' || type === 'Transport' || type === 'Convey';
      return (
        <svg width={size} height={size}>
          <rect x={1} y={1} width={18} height={18} rx={rounded ? 6 : 2} fill="#d7ecd2" stroke="#2f6b2a" strokeWidth={1.2} />
          <text x={10} y={14} textAnchor="middle" fontSize={9} fill="#2f6b2a" fontFamily="Arial">{type[0]}</text>
        </svg>
      );
    }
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

const DATA_MODULES: DataTab[] = ['Entity', 'Queue', 'Resource', 'Variable', 'Schedule', 'Set'];

const TRANSFER_MODULES: ModuleItem[] = (
  ['Station', 'Route', 'Request', 'Transport', 'Free', 'Access', 'Convey', 'Exit', 'Start', 'Stop'] as ModuleType[]
).map(type => ({ type, label: type, shape: <ModuleIcon type={type} /> }));
const TRANSFER_DATA: DataTab[] = ['Sequence', 'Transporter', 'Distance', 'Conveyor', 'Segment'];
const PROCESS_MODULES: ModuleItem[] = (
  ['Hold', 'Signal', 'Seize', 'Delay', 'Release', 'Match', 'ReadWrite'] as ModuleType[]
).map(type => ({ type, label: type, shape: <ModuleIcon type={type} /> }));
const PROCESS_DATA: DataTab[] = ['Failure', 'File', 'StateSet'];

function showSheet(tab: Parameters<ReturnType<typeof useUIStore.getState>['setActiveSpreadsheetTab']>[0]) {
  const ui = useUIStore.getState();
  ui.setSpreadsheetVisible(true);
  ui.setActiveSpreadsheetTab(tab);
}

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
      onClick={() => showSheet(item.type)}
      title={`Drag to add a ${item.label} module; click to show all ${item.label} modules in the spreadsheet`}
    >
      {item.shape}
      <span style={{ fontSize: 11 }}>{item.label}</span>
    </div>
  );
}

function DataItem({ name }: { name: DataTab }) {
  return (
    <div className="module-palette-item" role="button" onClick={() => showSheet(name)} title={`Show the ${name} spreadsheet`}>
      <svg width={20} height={20}>
        <rect x={1} y={1} width={18} height={18} fill="#f0e8c8" stroke="#8a7a3a" strokeWidth={1.2} />
        <text x={10} y={14} textAnchor="middle" fontSize={8} fill="#8a7a3a" fontFamily="Arial">D</text>
      </svg>
      <span style={{ fontSize: 11 }}>{name}</span>
    </div>
  );
}

/** Arena Navigate panel: the Top-Level and the submodels (click to show a level). */
function NavigatePanel() {
  const model = useModelStore(s => s.model);
  const current = useModelStore(s => s.currentSubmodel);
  const tree = submodelTree(model);
  const item = (id: string | null, label: string, depth: number) => (
    <div key={id ?? 'top'} role="treeitem" aria-selected={current === id} className="module-palette-item"
      onClick={() => cmd.openSubmodelLevel(id)} title={id ? `Open ${label}` : 'Show the Top-Level'}
      style={{ paddingLeft: 8 + depth * 12, fontSize: 11, background: current === id ? '#000080' : undefined,
        color: current === id ? 'white' : undefined }}>
      {id ? '▣ ' : '⌂ '}{label}
    </div>
  );
  return (
    <div role="tree" aria-label="Navigate">
      {item(null, 'Top-Level', 0)}
      {tree.map(([n, depth]) => item(n.id, n.config.name, depth + 1))}
      {!tree.length && (
        <div style={{ fontSize: 10, color: '#666', padding: '2px 8px 4px' }}>
          No submodels. Select modules and use Object &gt; Submodel: Create from Selection.
        </div>
      )}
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
        {DATA_MODULES.map(name => <DataItem key={name} name={name} />)}
      </PanelSection>

      <PanelSection title="Advanced Transfer" defaultOpen={false}>
        {TRANSFER_MODULES.map(item => <DraggableModuleItem key={item.type} item={item} />)}
        <div style={{ borderTop: '1px solid var(--chrome-border)', margin: '2px 6px' }} />
        {TRANSFER_DATA.map(name => <DataItem key={name} name={name} />)}
      </PanelSection>

      <PanelSection title="Advanced Process" defaultOpen={false}>
        {PROCESS_MODULES.map(item => <DraggableModuleItem key={item.type} item={item} />)}
        <div style={{ borderTop: '1px solid var(--chrome-border)', margin: '2px 6px' }} />
        {PROCESS_DATA.map(name => <DataItem key={name} name={name} />)}
      </PanelSection>

      <PanelSection title="Navigate" defaultOpen={false}>
        <NavigatePanel />
      </PanelSection>
    </div>
  );
}

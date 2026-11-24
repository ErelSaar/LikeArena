import { useState, useRef, useEffect } from 'react';
import { useModelStore } from '../store/modelStore';
import { useUIStore } from '../store/uiStore';
import type { ArenaModel } from '../modules/types';

interface MenuItem {
  label?: string;
  shortcut?: string;
  action?: () => void;
  separator?: boolean;
  disabled?: boolean;
  submenu?: MenuItem[];
}

interface MenuDef {
  label: string;
  items: MenuItem[];
}

function DropdownMenu({ items, onClose }: { items: MenuItem[]; onClose: () => void }) {
  return (
    <div className="dropdown-menu">
      {items.map((item, i) => {
        if (item.separator) return <div key={i} className="dropdown-separator" />;
        return (
          <div
            key={i}
            className={`dropdown-item ${item.disabled ? 'disabled' : ''}`}
            onClick={() => {
              if (!item.disabled && item.action) {
                item.action();
                onClose();
              }
            }}
          >
            <span>{item.label}</span>
            {item.shortcut && <span className="dropdown-shortcut">{item.shortcut}</span>}
          </div>
        );
      })}
    </div>
  );
}

export default function MenuBar() {
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const store = useModelStore();
  const ui = useUIStore();
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const saveModel = () => {
    const json = JSON.stringify(store.model, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${store.model.metadata.title || 'model'}.json`;
    a.click();
    URL.revokeObjectURL(url);
    store.markClean();
    ui.setStatusMessage('Model saved.');
  };

  const loadModel = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        try {
          const model = JSON.parse(ev.target?.result as string) as ArenaModel;
          store.loadModel(model);
          ui.setStatusMessage(`Opened: ${model.metadata?.title || file.name}`);
        } catch {
          alert('Failed to parse model file. Please check the file format.');
        }
      };
      reader.readAsText(file);
    };
    input.click();
  };

  const menus: MenuDef[] = [
    {
      label: 'File',
      items: [
        { label: 'New', shortcut: 'Ctrl+N', action: () => { store.newModel(); ui.setStatusMessage('New model created.'); } },
        { label: 'Open...', shortcut: 'Ctrl+O', action: loadModel },
        { label: 'Save', shortcut: 'Ctrl+S', action: saveModel },
        { label: 'Save As...', action: saveModel },
        { separator: true },
        { label: 'Exit', action: () => window.close() },
      ],
    },
    {
      label: 'Edit',
      items: [
        { label: 'Undo', shortcut: 'Ctrl+Z', action: () => store.undo(), disabled: store.historyIndex <= 0 },
        { label: 'Redo', shortcut: 'Ctrl+Y', action: () => store.redo(), disabled: store.historyIndex >= store.history.length - 1 },
        { separator: true },
        { label: 'Select All', shortcut: 'Ctrl+A', action: () => {
          store.selectNodes(store.model.nodes.map(n => n.id));
        }},
        { separator: true },
        { label: 'Delete', shortcut: 'Del', action: () => {
          store.deleteNodes(store.selectedNodeIds);
          store.deleteEdges(store.selectedEdgeIds);
        }},
      ],
    },
    {
      label: 'View',
      items: [
        { label: 'Project Bar', action: () => ui.setProjectBarVisible(!ui.projectBarVisible) },
        { label: 'Spreadsheet View', action: () => ui.setSpreadsheetVisible(!ui.spreadsheetVisible) },
        { separator: true },
        { label: ui.showGrid ? '✓ Grid' : '  Grid', action: () => ui.setShowGrid(!ui.showGrid) },
        { label: ui.snapToGrid ? '✓ Snap to Grid' : '  Snap to Grid', action: () => ui.setSnapToGrid(!ui.snapToGrid) },
      ],
    },
    {
      label: 'Tools',
      items: [
        { label: 'Run Setup...', action: () => ui.openModuleDialog('RunSetup') },
      ],
    },
    {
      label: 'Arrange',
      items: [
        { label: 'Align Left', disabled: true },
        { label: 'Align Center', disabled: true },
        { label: 'Align Top', disabled: true },
        { separator: true },
        { label: 'Distribute Horizontally', disabled: true },
        { label: 'Distribute Vertically', disabled: true },
      ],
    },
    {
      label: 'Object',
      items: [
        { label: 'Properties', shortcut: 'Alt+Enter', action: () => {
          const id = store.selectedNodeIds[0];
          if (id) {
            const node = store.model.nodes.find(n => n.id === id);
            if (node) ui.openModuleDialog(node.type as Parameters<typeof ui.openModuleDialog>[0], id);
          }
        }},
      ],
    },
    {
      label: 'Run',
      items: [
        { label: 'Setup...', action: () => ui.openModuleDialog('RunSetup') },
        { separator: true },
        { label: 'Go', shortcut: 'F5', action: () => ui.setStatusMessage('Simulation running... (connect backend)') },
        { label: 'Pause', disabled: true },
        { label: 'Stop', disabled: true },
        { label: 'Reset', disabled: true },
        { separator: true },
        { label: 'Step', shortcut: 'F10', disabled: true },
        { label: 'Fast Forward', disabled: true },
      ],
    },
    {
      label: 'Window',
      items: [
        { label: 'Flowchart View', action: () => {} },
        { label: 'Spreadsheet View', action: () => ui.setSpreadsheetVisible(!ui.spreadsheetVisible) },
      ],
    },
    {
      label: 'Help',
      items: [
        { label: 'LikeArena Help', disabled: true },
        { separator: true },
        { label: 'About LikeArena', action: () => ui.openModuleDialog('About') },
      ],
    },
  ];

  return (
    <div ref={menuRef} className="menu-bar" style={{ zIndex: 100 }}>
      {menus.map(menu => (
        <div
          key={menu.label}
          className={`menu-item ${openMenu === menu.label ? 'active' : ''}`}
          onClick={() => setOpenMenu(openMenu === menu.label ? null : menu.label)}
        >
          {menu.label}
          {openMenu === menu.label && (
            <DropdownMenu items={menu.items} onClose={() => setOpenMenu(null)} />
          )}
        </div>
      ))}
    </div>
  );
}

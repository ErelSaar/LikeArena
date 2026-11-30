import { useState, useRef, useEffect } from 'react';
import { useModelStore, selectUndoLabel, selectRedoLabel } from '../store/modelStore';
import { useUIStore } from '../store/uiStore';
import MenuList, { type MenuItem } from './MenuList';
import { shortcut } from '../platform';
import { supportsFileSystemAccess } from '../persistence/fileAccess';
import * as cmd from '../commands';

interface MenuDef {
  label: string;
  items: MenuItem[];
}

export default function MenuBar() {
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const ui = useUIStore();
  const undoLabel = useModelStore(selectUndoLabel);
  const redoLabel = useModelStore(selectRedoLabel);
  const nodeCount = useModelStore(s => s.model.nodes.length);
  const hasSelection = useModelStore(s => s.selectedNodeIds.length > 0);
  const hasAnySelection = useModelStore(s => s.selectedNodeIds.length + s.selectedEdgeIds.length > 0);
  const hasClipboard = useModelStore(s => !!s.clipboard?.nodes.length);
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

  const recentItems: MenuItem[] = supportsFileSystemAccess() && ui.recentFiles.length
    ? [{ separator: true }, ...ui.recentFiles.map((f, i) => ({
        label: `${i + 1}  ${f.name}`,
        action: () => { cmd.openRecentFile(i); },
      }))]
    : [];

  const menus: MenuDef[] = [
    {
      label: 'File',
      items: [
        { label: 'New', shortcut: 'Ctrl+N', action: () => { cmd.newModel(); } },
        { label: 'Open...', shortcut: shortcut('O'), action: () => { cmd.openModel(); } },
        { separator: true },
        { label: 'Save', shortcut: shortcut('S'), action: () => { cmd.saveModel(); } },
        { label: 'Save As...', shortcut: shortcut('S', { shift: true }), action: () => { cmd.saveModelAs(); } },
        ...recentItems,
      ],
    },
    {
      label: 'Edit',
      items: [
        { label: undoLabel ? `Undo ${undoLabel}` : 'Undo', shortcut: shortcut('Z'), action: cmd.undo, disabled: !undoLabel },
        { label: redoLabel ? `Redo ${redoLabel}` : 'Redo', shortcut: shortcut('Z', { shift: true }), action: cmd.redo, disabled: !redoLabel },
        { separator: true },
        { label: 'Cut', shortcut: shortcut('X'), action: cmd.cut, disabled: !hasSelection },
        { label: 'Copy', shortcut: shortcut('C'), action: cmd.copy, disabled: !hasSelection },
        { label: 'Paste', shortcut: shortcut('V'), action: cmd.paste, disabled: !hasClipboard },
        { label: 'Duplicate', shortcut: shortcut('D'), action: cmd.duplicate, disabled: !hasSelection },
        { label: 'Delete', shortcut: 'Del', action: cmd.deleteSelection, disabled: !hasAnySelection },
        { separator: true },
        { label: 'Select All', shortcut: shortcut('A'), action: cmd.selectAll, disabled: nodeCount === 0 },
      ],
    },
    {
      label: 'View',
      items: [
        { label: 'Project Bar', checked: ui.projectBarVisible, action: () => ui.setProjectBarVisible(!ui.projectBarVisible) },
        { label: 'Spreadsheet View', checked: ui.spreadsheetVisible, action: () => ui.setSpreadsheetVisible(!ui.spreadsheetVisible) },
        { separator: true },
        { label: 'Grid', checked: ui.showGrid, action: () => ui.setShowGrid(!ui.showGrid) },
        { label: 'Snap to Grid', checked: ui.snapToGrid, action: () => ui.setSnapToGrid(!ui.snapToGrid) },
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
        { label: 'Properties...', shortcut: 'Alt+Enter', action: () => cmd.openProperties(), disabled: !hasSelection },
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
          onMouseEnter={() => { if (openMenu && openMenu !== menu.label) setOpenMenu(menu.label); }}
        >
          {menu.label}
          {openMenu === menu.label && (
            <MenuList items={menu.items} onClose={() => setOpenMenu(null)} />
          )}
        </div>
      ))}
    </div>
  );
}

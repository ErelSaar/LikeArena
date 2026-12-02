import { useState, useRef, useEffect } from 'react';
import { useModelStore, selectUndoLabel, selectRedoLabel } from '../store/modelStore';
import { useUIStore } from '../store/uiStore';
import { useRunStore } from '../store/runStore';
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
  const multi = useModelStore(s => s.selectedNodeIds.length > 1);
  const currentSubmodel = useModelStore(s => s.currentSubmodel);
  const selectedSubmodel = useModelStore(s => s.selectedNodeIds.length === 1
    && s.model.nodes.some(n => n.id === s.selectedNodeIds[0] && n.type === 'Submodel'));
  const hasAnySelection = useModelStore(s => s.selectedNodeIds.length + s.selectedEdgeIds.length > 0);
  const hasClipboard = useModelStore(s => !!s.clipboard?.nodes.length);
  const menuRef = useRef<HTMLDivElement>(null);
  const running = useRunStore(s => s.status === 'running');
  const runStatus = useRunStore(s => s.status);
  const inRun = runStatus === 'animating' || runStatus === 'paused';
  const hasResults = useRunStore(s => !!s.results);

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
        { label: 'Examples...', action: () => ui.openModuleDialog('Examples') },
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
        { separator: true },
        { label: 'Named Views...', action: () => ui.openModuleDialog('NamedViews') },
      ],
    },
    {
      label: 'Tools',
      items: [
        { label: 'Input Analyzer...', action: () => ui.openModuleDialog('InputAnalyzer') },
        { label: 'Process Analyzer...', action: () => ui.openModuleDialog('ProcessAnalyzer') },
        { label: 'Run Setup...', action: () => ui.openModuleDialog('RunSetup') },
      ],
    },
    {
      label: 'Arrange',
      items: [
        { label: 'Align Left', action: () => cmd.align('left'), disabled: !multi },
        { label: 'Align Center', action: () => cmd.align('center'), disabled: !multi },
        { label: 'Align Right', action: () => cmd.align('right'), disabled: !multi },
        { label: 'Align Top', action: () => cmd.align('top'), disabled: !multi },
        { label: 'Align Middle', action: () => cmd.align('middle'), disabled: !multi },
        { label: 'Align Bottom', action: () => cmd.align('bottom'), disabled: !multi },
        { separator: true },
        { label: 'Distribute Horizontally', action: () => cmd.align('distribute-h'), disabled: !multi },
        { label: 'Distribute Vertically', action: () => cmd.align('distribute-v'), disabled: !multi },
      ],
    },
    {
      label: 'Object',
      items: [
        { label: 'Properties...', shortcut: 'Alt+Enter', action: () => cmd.openProperties(), disabled: !hasSelection },
        { separator: true },
        { label: 'Auto-Connect', checked: ui.autoConnect, action: () => ui.setAutoConnect(!ui.autoConnect) },
        { separator: true },
        { label: 'Submodel: Create from Selection', action: cmd.createSubmodel, disabled: !hasSelection || inRun },
        { label: 'Submodel: Open', action: () => cmd.openSubmodel(), disabled: !selectedSubmodel },
        { label: 'Submodel: Close', action: cmd.closeSubmodel, disabled: !currentSubmodel },
        { label: 'Submodel: Ungroup', action: () => cmd.ungroupSubmodel(), disabled: !selectedSubmodel || inRun },
      ],
    },
    {
      label: 'Run',
      items: [
        { label: 'Setup...', action: () => ui.openModuleDialog('RunSetup') },
        { separator: true },
        { label: 'Go', shortcut: 'F5', action: () => { cmd.runSimulation(); }, disabled: running || runStatus === 'animating' },
        { label: 'Step', shortcut: 'F10', action: () => { cmd.stepSimulation(); }, disabled: running },
        { label: 'Fast-Forward', action: () => { cmd.fastForward(); }, disabled: running },
        { label: 'Pause', shortcut: 'Esc', action: cmd.pauseSimulation, disabled: runStatus !== 'animating' },
        { label: 'End', action: cmd.endSimulation, disabled: !inRun },
        { separator: true },
        { label: 'Check Model', shortcut: 'F4', action: () => { cmd.checkModel(); }, disabled: inRun },
        { label: 'Reports', action: cmd.showReport, disabled: !hasResults || inRun },
      ],
    },
    {
      label: 'Help',
      items: [
        { label: 'LikeArena Help', shortcut: 'F1', action: () => ui.openHelp('index') },
        { label: 'Expressions', action: () => ui.openHelp('expressions') },
        { label: 'Examples...', action: () => ui.openModuleDialog('Examples') },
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

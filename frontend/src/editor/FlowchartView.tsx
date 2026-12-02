import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ReactFlow, Background, Controls, MiniMap, useReactFlow,
  type Connection, type Node, type Edge,
  BackgroundVariant, type NodeChangeset, type EdgeChangeset, SelectionMode,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';

import CreateNode from './nodes/CreateNode';
import DisposeNode from './nodes/DisposeNode';
import ProcessNode from './nodes/ProcessNode';
import DecideNode from './nodes/DecideNode';
import BatchNode from './nodes/BatchNode';
import SeparateNode from './nodes/SeparateNode';
import AssignNode from './nodes/AssignNode';
import RecordNode from './nodes/RecordNode';
import AnnotationNode from './nodes/AnnotationNode';
import TransferNode from './nodes/TransferNode';

import { useModelStore } from '../store/modelStore';
import { useUIStore } from '../store/uiStore';
import type { ModuleType } from '../modules/types';
import MenuList, { type MenuItem } from '../components/MenuList';
import { connectionProblem, DRAW_TYPES } from '../modules/exits';
import AnimationLayer from '../animation/AnimationLayer';
import { registerViewport } from './viewportBridge';
import { useRunStore } from '../store/runStore';
import { shortcut } from '../platform';
import * as cmd from '../commands';

const nodeTypes = {
  Create: CreateNode,
  Dispose: DisposeNode,
  Process: ProcessNode,
  Decide: DecideNode,
  Batch: BatchNode,
  Separate: SeparateNode,
  Assign: AssignNode,
  Record: RecordNode,
  Station: TransferNode,
  Route: TransferNode,
  Request: TransferNode,
  Transport: TransferNode,
  Free: TransferNode,
  Access: TransferNode,
  Convey: TransferNode,
  Exit: TransferNode,
  Start: TransferNode,
  Stop: TransferNode,
  ReadWrite: TransferNode,
  Hold: TransferNode,
  Signal: TransferNode,
  Seize: TransferNode,
  Delay: TransferNode,
  Release: TransferNode,
  Match: TransferNode,
  Clock: AnnotationNode,
  Date: AnnotationNode,
  Variable: AnnotationNode,
  Level: AnnotationNode,
  Plot: AnnotationNode,
  Histogram: AnnotationNode,
  AnimQueue: AnnotationNode,
  AnimResource: AnnotationNode,
  Line: AnnotationNode,
  Box: AnnotationNode,
  Ellipse: AnnotationNode,
  Text: AnnotationNode,
};

const EDGE_MARKER = { type: 'arrowclosed' as const, width: 12, height: 12 };

interface ContextMenuState {
  x: number;
  y: number;
  target: 'node' | 'edge' | 'pane';
}

export default function FlowchartView() {
  const nodes = useModelStore(s => s.model.nodes);
  const edges = useModelStore(s => s.model.edges);
  const selectedNodeIds = useModelStore(s => s.selectedNodeIds);
  const selectedEdgeIds = useModelStore(s => s.selectedEdgeIds);
  const hasClipboard = useModelStore(s => !!s.clipboard?.nodes.length);
  const snapToGrid = useUIStore(s => s.snapToGrid);
  const gridSize = useUIStore(s => s.gridSize);
  const showGrid = useUIStore(s => s.showGrid);
  const documentId = useModelStore(s => s.documentId);
  const locked = useRunStore(s => s.status === 'animating' || s.status === 'paused' || s.status === 'running');
  const { screenToFlowPosition, fitView, setViewport, getViewport, zoomIn, zoomOut, zoomTo } = useReactFlow();
  useEffect(() => {
    registerViewport({
      get: getViewport,
      set: v => { setViewport(v, { duration: 300 }); },
      zoomIn: () => { zoomIn({ duration: 150 }); },
      zoomOut: () => { zoomOut({ duration: 150 }); },
      zoomTo: z => { zoomTo(z, { duration: 150 }); },
      fit: () => { fitView({ padding: 0.15, duration: 200 }); },
      center: () => {
        const r = wrapperRef.current?.getBoundingClientRect();
        return r ? screenToFlowPosition({ x: r.left + r.width / 2, y: r.top + r.height / 2 }) : { x: 0, y: 0 };
      },
    });
    return () => registerViewport(null);
  }, [getViewport, setViewport, zoomIn, zoomOut, zoomTo, fitView, screenToFlowPosition]);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<ContextMenuState | null>(null);

  // Selection is part of what React Flow renders, so it must be passed in:
  // without `selected`, clicks never "stick" and Delete has nothing to delete.
  const flowNodes = useMemo<Node[]>(() => {
    const sel = new Set(selectedNodeIds);
    return nodes.map(n => ({
      id: n.id,
      type: n.type,
      position: n.position,
      data: { config: n.config },
      selected: sel.has(n.id),
      // Drawings sit behind the flowchart; Bring to Front / Send to Back change it.
      zIndex: (n.config as { z?: number }).z ?? (DRAW_TYPES.has(n.type) ? -10 : 0),
    }));
  }, [nodes, selectedNodeIds]);

  const flowEdges = useMemo<Edge[]>(() => {
    const sel = new Set(selectedEdgeIds);
    return edges.map(e => ({
      id: e.id,
      source: e.source,
      target: e.target,
      sourceHandle: e.sourceHandle,
      targetHandle: e.targetHandle,
      label: e.label,
      type: 'smoothstep',
      markerEnd: EDGE_MARKER,
      selected: sel.has(e.id),
      style: sel.has(e.id) ? { stroke: '#0078d4', strokeWidth: 2 } : undefined,
    }));
  }, [edges, selectedEdgeIds]);

  const onNodesChange = useCallback((changes: NodeChangeset<Node>) => {
    const store = useModelStore.getState();
    const moves = changes.getByType('position')
      .filter(c => c.position)
      .map(c => ({ id: c.id, position: c.position! }));
    if (moves.length) store.moveNodesTransient(moves);
    const sel = changes.getByType('select');
    if (sel.length) {
      store.applySelectionChanges('node', sel);
      const picked = sel.find(c => c.selected);
      const n = picked && store.model.nodes.find(x => x.id === picked.id);
      if (n) useUIStore.getState().setActiveSpreadsheetTab(n.type);
    }
    // 'remove' changes are not produced: deletion is handled by our own
    // keyboard shortcut so that it is a single undoable step.
  }, []);

  const onEdgesChange = useCallback((changes: EdgeChangeset<Edge>) => {
    const sel = changes.getByType('select');
    if (sel.length) useModelStore.getState().applySelectionChanges('edge', sel);
  }, []);

  const onConnect = useCallback((connection: Connection) => {
    if (!connection.source || !connection.target) return;
    const problem = useModelStore.getState().addEdge({
      source: connection.source,
      target: connection.target,
      sourceHandle: connection.sourceHandle ?? 'out',
      targetHandle: connection.targetHandle ?? 'in',
    });
    useUIStore.getState().setStatusMessage(problem ?? 'Connected.');
  }, []);

  // Arena connection rules, checked while dragging so invalid targets are not offered.
  const isValidConnection = useCallback((c: Connection | Edge) =>
    !connectionProblem(useModelStore.getState().model, { source: c.source, target: c.target, sourceHandle: c.sourceHandle }), []);

  const onDragGestureStart = useCallback(() => useModelStore.getState().beginTransaction(), []);
  const onDragGestureStop = useCallback((_e: unknown, _n: unknown, dragged?: Node[]) => {
    const n = dragged?.length ?? useModelStore.getState().selectedNodeIds.length;
    useModelStore.getState().endTransaction(n > 1 ? `Move ${n} modules` : 'Move module');
  }, []);
  const onSelectionDragStop = useCallback((_e: unknown, dragged: Node[]) => {
    const n = dragged.length;
    useModelStore.getState().endTransaction(n > 1 ? `Move ${n} modules` : 'Move module');
  }, []);

  // Clicking a module shows all modules of its type in the spreadsheet (Arena).
  const onNodeClick = useCallback((_event: React.MouseEvent, node: Node) => {
    useUIStore.getState().setActiveSpreadsheetTab(node.type as ModuleType);
  }, []);

  const onNodeDoubleClick = useCallback((_event: React.MouseEvent, node: Node) => {
    if (useRunStore.getState().status === 'animating' || useRunStore.getState().status === 'paused') return;
    cmd.openProperties(node.id);
  }, []);

  const onDrop = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    const type = event.dataTransfer.getData('application/likarena-module') as ModuleType;
    if (!type) return;
    if (useRunStore.getState().status === 'animating' || useRunStore.getState().status === 'paused') {
      useUIStore.getState().setStatusMessage('The model cannot be edited during a run. Press End to edit.');
      return;
    }
    // Convert from screen to canvas coordinates so the module lands under the
    // cursor at any zoom / pan.
    const position = screenToFlowPosition({ x: event.clientX, y: event.clientY });
    if (snapToGrid) {
      position.x = Math.round(position.x / gridSize) * gridSize;
      position.y = Math.round(position.y / gridSize) * gridSize;
    }
    const store = useModelStore.getState();
    const ui = useUIStore.getState();
    // Auto-Connect: connect from the single selected module, like Arena.
    const from = ui.autoConnect && store.selectedNodeIds.length === 1 ? store.selectedNodeIds[0] : null;
    const edgesBefore = store.model.edges.length;
    const node = store.addNode(type, position, from);
    const connected = useModelStore.getState().model.edges.length > edgesBefore;
    ui.setStatusMessage(`Added ${node.config.name}${connected ? ' (auto-connected)' : ''}`);
    ui.setActiveSpreadsheetTab(type);
    wrapperRef.current?.focus();
  }, [screenToFlowPosition, snapToGrid, gridSize]);

  const onDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  }, []);

  // Find (Check Model / run errors): select the module and scroll it into view.
  const focusRequest = useUIStore(s => s.focusRequest);
  const { setCenter, getZoom } = useReactFlow();
  useEffect(() => {
    if (!focusRequest) return;
    const n = useModelStore.getState().model.nodes.find(x => x.id === focusRequest.nodeId);
    if (!n) return;
    useModelStore.getState().setSelection([n.id], []);
    setCenter(n.position.x + 50, n.position.y + 30, { zoom: Math.max(getZoom(), 1), duration: 300 });
  }, [focusRequest, setCenter, getZoom]);

  // When a document is opened (or a new one started), frame it like Arena:
  // fit the model on screen but never zoom in past 100%.
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      if (useModelStore.getState().model.nodes.length) fitView({ padding: 0.15, maxZoom: 1 });
      else setViewport({ x: 0, y: 0, zoom: 1 });
    });
    return () => cancelAnimationFrame(id);
  }, [documentId, fitView, setViewport]);

  // --- Context menu -------------------------------------------------------
  const openMenu = (event: React.MouseEvent | MouseEvent, target: ContextMenuState['target']) => {
    event.preventDefault();
    const rect = wrapperRef.current?.getBoundingClientRect();
    setMenu({ x: event.clientX - (rect?.left ?? 0), y: event.clientY - (rect?.top ?? 0), target });
  };

  const onNodeContextMenu = useCallback((event: React.MouseEvent, node: Node) => {
    const s = useModelStore.getState();
    if (!s.selectedNodeIds.includes(node.id)) s.setSelection([node.id], []);
    openMenu(event, 'node');
  }, []);

  const onEdgeContextMenu = useCallback((event: React.MouseEvent, edge: Edge) => {
    const s = useModelStore.getState();
    if (!s.selectedEdgeIds.includes(edge.id)) s.setSelection([], [edge.id]);
    openMenu(event, 'edge');
  }, []);

  const onPaneContextMenu = useCallback((event: React.MouseEvent | MouseEvent) => {
    useModelStore.getState().clearSelection();
    openMenu(event, 'pane');
  }, []);

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', onKey);
    window.addEventListener('blur', close);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('blur', close);
    };
  }, [menu]);

  const menuItems: MenuItem[] = menu?.target === 'node' ? [
    { label: 'Properties...', action: () => cmd.openProperties() },
    { separator: true },
    { label: 'Cut', shortcut: shortcut('X'), action: cmd.cut },
    { label: 'Copy', shortcut: shortcut('C'), action: cmd.copy },
    { label: 'Paste', shortcut: shortcut('V'), action: cmd.paste, disabled: !hasClipboard },
    { label: 'Duplicate', shortcut: shortcut('D'), action: cmd.duplicate },
    { separator: true },
    { label: 'Delete', shortcut: 'Del', action: cmd.deleteSelection },
  ] : menu?.target === 'edge' ? [
    { label: 'Delete', shortcut: 'Del', action: cmd.deleteSelection },
  ] : [
    { label: 'Paste', shortcut: shortcut('V'), action: cmd.paste, disabled: !hasClipboard },
    { label: 'Select All', shortcut: shortcut('A'), action: cmd.selectAll, disabled: nodes.length === 0 },
  ];

  return (
    <div
      ref={wrapperRef}
      tabIndex={-1}
      data-testid="flowchart"
      style={{ width: '100%', height: '100%', background: 'white', position: 'relative', outline: 'none' }}
      onDrop={onDrop}
      onDragOver={onDragOver}
    >
      <ReactFlow
        nodes={flowNodes}
        edges={flowEdges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onMove={(_e, vp) => useUIStore.getState().setZoom(vp.zoom)}
        isValidConnection={isValidConnection}
        onNodeClick={onNodeClick}
        onNodeDoubleClick={onNodeDoubleClick}
        onNodeDragStart={onDragGestureStart}
        onNodeDragStop={onDragGestureStop}
        onSelectionDragStart={onDragGestureStart}
        onSelectionDragStop={onSelectionDragStop}
        onNodeContextMenu={onNodeContextMenu}
        onEdgeContextMenu={onEdgeContextMenu}
        onPaneContextMenu={onPaneContextMenu}
        onSelectionContextMenu={(e) => openMenu(e, 'node')}
        nodeTypes={nodeTypes}
        snapToGrid={snapToGrid}
        snapGrid={[gridSize, gridSize]}
        defaultViewport={{ x: 0, y: 0, zoom: 1 }}
        minZoom={0.1}
        // Arena-style canvas: drag on empty space draws a selection box,
        // scroll/trackpad pans, pinch or the zoom buttons zoom.
        selectionOnDrag
        selectionMode={SelectionMode.Partial}
        panOnDrag={[1]}
        panOnScroll
        zoomOnScroll={false}
        deleteKeyCode={null}
        nodesDraggable={!locked}
        nodesConnectable={!locked}
        elementsSelectable={!locked}
        selectionKeyCode={null}
        multiSelectionKeyCode={['Shift', 'Meta', 'Control']}
        defaultEdgeOptions={{ type: 'smoothstep', markerEnd: EDGE_MARKER }}
      >
        <AnimationLayer />
        {showGrid && (
          <Background variant={BackgroundVariant.Dots} gap={gridSize} size={1} color="#d0d0d0" />
        )}
        <Controls showInteractive={false} style={{ bottom: 8, right: 8, left: 'auto' }} />
        <MiniMap
          style={{ bottom: 8, left: 8, width: 120, height: 80 }}
          nodeColor="#c8d8f0"
          maskColor="rgba(200,200,200,0.4)"
        />
      </ReactFlow>
      {menu && (
        <MenuList
          items={menuItems}
          onClose={() => setMenu(null)}
          style={{ position: 'absolute', left: menu.x, top: menu.y, zIndex: 1000 }}
        />
      )}
    </div>
  );
}

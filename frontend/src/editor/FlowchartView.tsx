import { useCallback, useRef } from 'react';
import {
  ReactFlow, Background, Controls, MiniMap,
  type Connection, type Node, type Edge,
  BackgroundVariant, type NodeChangeset, type EdgeChangeset,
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

import { useModelStore } from '../store/modelStore';
import { useUIStore } from '../store/uiStore';
import type { ArenaNode, ArenaEdge, ModuleType } from '../modules/types';

const nodeTypes = {
  Create: CreateNode,
  Dispose: DisposeNode,
  Process: ProcessNode,
  Decide: DecideNode,
  Batch: BatchNode,
  Separate: SeparateNode,
  Assign: AssignNode,
  Record: RecordNode,
};

function arenaToFlow(node: ArenaNode): Node {
  return {
    id: node.id,
    type: node.type,
    position: node.position,
    data: { config: node.config },
    selected: false,
  };
}

function arenaEdgeToFlow(edge: ArenaEdge): Edge {
  return {
    id: edge.id,
    source: edge.source,
    target: edge.target,
    sourceHandle: edge.sourceHandle,
    targetHandle: edge.targetHandle,
    label: edge.label,
    type: 'smoothstep',
    markerEnd: { type: 'arrowclosed' as const, width: 12, height: 12 },
  };
}

export default function FlowchartView() {
  const modelStore = useModelStore();
  const ui = useUIStore();
  const reactFlowWrapper = useRef<HTMLDivElement>(null);

  const flowNodes = modelStore.model.nodes.map(arenaToFlow);
  const flowEdges = modelStore.model.edges.map(arenaEdgeToFlow);

  const onNodesChange = useCallback((changes: NodeChangeset<Node>) => {
    for (const change of changes) {
      if (change.type === 'position' && change.position) {
        modelStore.updateNodePosition(change.id, change.position);
      }
      if (change.type === 'remove') {
        modelStore.deleteNodes([change.id]);
      }
      if (change.type === 'select') {
        if (change.selected) {
          modelStore.selectNodes([change.id]);
        }
      }
    }
  }, [modelStore]);

  const onEdgesChange = useCallback((changes: EdgeChangeset<Edge>) => {
    for (const change of changes) {
      if (change.type === 'remove') {
        modelStore.deleteEdges([change.id]);
      }
    }
  }, [modelStore]);

  const onConnect = useCallback((connection: Connection) => {
    if (!connection.source || !connection.target) return;
    modelStore.addEdge({
      source: connection.source,
      target: connection.target,
      sourceHandle: connection.sourceHandle ?? 'out',
      targetHandle: connection.targetHandle ?? 'in',
    });
  }, [modelStore]);

  const onNodeDoubleClick = useCallback((_event: React.MouseEvent, node: Node) => {
    const type = node.type as ModuleType;
    ui.openModuleDialog(type as Parameters<typeof ui.openModuleDialog>[0], node.id);
  }, [ui]);

  const onDrop = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    const type = event.dataTransfer.getData('application/likarena-module') as ModuleType;
    if (!type || !reactFlowWrapper.current) return;

    const rect = reactFlowWrapper.current.getBoundingClientRect();
    const position = {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    };
    if (ui.snapToGrid) {
      const g = ui.gridSize;
      position.x = Math.round(position.x / g) * g;
      position.y = Math.round(position.y / g) * g;
    }

    modelStore.addNode(type, position);
    ui.setStatusMessage(`Added ${type} module`);
  }, [modelStore, ui]);

  const onDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  }, []);

  return (
    <div
      ref={reactFlowWrapper}
      style={{ width: '100%', height: '100%', background: 'white' }}
      onDrop={onDrop}
      onDragOver={onDragOver}
    >
      <ReactFlow
        nodes={flowNodes}
        edges={flowEdges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onNodeDoubleClick={onNodeDoubleClick}
        nodeTypes={nodeTypes}
        snapToGrid={ui.snapToGrid}
        snapGrid={[ui.gridSize, ui.gridSize]}
        fitView
        deleteKeyCode="Delete"
        multiSelectionKeyCode="Shift"
        defaultEdgeOptions={{
          type: 'smoothstep',
          markerEnd: { type: 'arrowclosed' as const, width: 12, height: 12 },
        }}
      >
        {ui.showGrid && (
          <Background
            variant={BackgroundVariant.Dots}
            gap={ui.gridSize}
            size={1}
            color="#d0d0d0"
          />
        )}
        <Controls showInteractive={false} style={{ bottom: 8, right: 8, left: 'auto' }} />
        <MiniMap
          style={{ bottom: 8, left: 8, width: 120, height: 80 }}
          nodeColor="#c8d8f0"
          maskColor="rgba(200,200,200,0.4)"
        />
      </ReactFlow>
    </div>
  );
}

import { useCallback, useEffect } from 'react';
import { ReactFlowProvider } from '@xyflow/react';

import MenuBar from './components/MenuBar';
import Toolbars from './components/Toolbars';
import ProjectBar from './components/ProjectBar';
import FlowchartView from './editor/FlowchartView';
import SpreadsheetView from './components/SpreadsheetView';
import DialogManager from './components/DialogManager';
import MessageBox from './components/MessageBox';
import IssuesWindow from './components/IssuesWindow';
import ReportView from './reports/ReportView';
import HelpWindow from './help/HelpWindow';
import SubmodelConnectDialog from './components/dialogs/SubmodelConnectDialog';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import { startAutosave, loadRecentFiles } from './persistence/session';
import { offerRecovery } from './commands';
import { useRunStore } from './store/runStore';

import { useUIStore } from './store/uiStore';
import { useModelStore } from './store/modelStore';

function StatusBar() {
  const ui = useUIStore();
  const store = useModelStore();
  const nodeCount = store.model.nodes.length;
  const edgeCount = store.model.edges.length;

  return (
    <div style={{
      height: 20,
      background: 'var(--chrome-bg)',
      borderTop: '1px solid var(--chrome-border)',
      display: 'flex',
      alignItems: 'center',
      padding: '0 6px',
      fontSize: 11,
      gap: 12,
      flexShrink: 0,
    }}>
      <span>{ui.statusMessage}</span>
      <span style={{ marginLeft: 'auto', color: '#666' }}>
        Modules: {nodeCount} | Connections: {edgeCount}
        {store.isDirty && ' | *Modified'}
      </span>
    </div>
  );
}

function HResizer({ onResize }: { onResize: (dx: number) => void }) {
  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const onMove = (ev: MouseEvent) => onResize(ev.clientX - startX);
    const onUp = () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  }, [onResize]);

  return <div className="resizer-h" onMouseDown={handleMouseDown} />;
}

function VResizer({ onResize }: { onResize: (dy: number) => void }) {
  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const onMove = (ev: MouseEvent) => onResize(ev.clientY - startY);
    const onUp = () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  }, [onResize]);

  return <div className="resizer-v" onMouseDown={handleMouseDown} />;
}

/** Covers a panel while a run is animated: the model is read-only until End. */
function RunLock({ children }: { children: React.ReactNode }) {
  const locked = useRunStore(s => s.status === 'animating' || s.status === 'paused');
  return (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
      {children}
      {locked && (
        <div title="The model cannot be edited during a run. Press End to edit."
          style={{ position: 'absolute', inset: 0, background: 'rgba(220,220,220,0.45)', cursor: 'not-allowed', zIndex: 20 }} />
      )}
    </div>
  );
}

export default function App() {
  const ui = useUIStore();
  const store = useModelStore();

  useKeyboardShortcuts();

  // Autosave, crash recovery and recent files (once per page load).
  useEffect(() => {
    const stop = startAutosave();
    loadRecentFiles();
    offerRecovery();
    return stop;
  }, []);

  // Warn before closing / reloading the tab with unsaved changes.
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (!useModelStore.getState().isDirty) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, []);

  const docName = store.fileName ?? (store.model.metadata.title || 'Untitled Model');
  useEffect(() => {
    document.title = `${store.isDirty ? '* ' : ''}${docName} — LikeArena`;
  }, [docName, store.isDirty]);

  const handleHResize = useCallback((dx: number) => {
    ui.setProjectBarWidth(Math.max(140, Math.min(320, ui.projectBarWidth + dx)));
  }, [ui]);

  const handleVResize = useCallback((dy: number) => {
    ui.setSpreadsheetHeight(Math.max(100, Math.min(400, ui.spreadsheetHeight - dy)));
  }, [ui]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', width: '100vw', height: '100vh', overflow: 'hidden' }}>
      {/* Title bar */}
      <div style={{
        background: 'linear-gradient(to right, #000080, #1084d0)',
        color: 'white',
        padding: '2px 8px',
        fontSize: 11,
        fontWeight: 'bold',
        flexShrink: 0,
      }}>
        LikeArena — {docName}{store.isDirty ? ' *' : ''}
      </div>

      <MenuBar />
      <Toolbars />

      {/* Main content */}
      <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
        {ui.projectBarVisible && (
          <>
            <div style={{ width: ui.projectBarWidth, flexShrink: 0, overflow: 'hidden' }}>
              <RunLock><ProjectBar /></RunLock>
            </div>
            <HResizer onResize={handleHResize} />
          </>
        )}

        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <div style={{ flex: 1, overflow: 'hidden' }}>
            <ReactFlowProvider>
              <FlowchartView />
            </ReactFlowProvider>
          </div>

          {ui.spreadsheetVisible && (
            <>
              <VResizer onResize={handleVResize} />
              <div style={{ height: ui.spreadsheetHeight, flexShrink: 0, overflow: 'hidden' }}>
                <RunLock><SpreadsheetView /></RunLock>
              </div>
            </>
          )}
        </div>
      </div>

      <StatusBar />
      <DialogManager />
      <ReportView />
      <SubmodelConnectDialog />
      <HelpWindow />
      <IssuesWindow />
      <MessageBox />
    </div>
  );
}

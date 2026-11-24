import { useModelStore } from '../store/modelStore';
import { useUIStore } from '../store/uiStore';
import { useRunStore } from '../store/runStore';
import type { ArenaModel } from '../modules/types';

function ToolbarBtn({ title, onClick, disabled, active, children }: {
  title: string;
  onClick?: () => void;
  disabled?: boolean;
  active?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      className={`toolbar-btn ${active ? 'active' : ''}`}
      title={title}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  );
}

function StandardToolbar() {
  const store = useModelStore();
  const ui = useUIStore();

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
          alert('Failed to parse model file.');
        }
      };
      reader.readAsText(file);
    };
    input.click();
  };

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 1 }}>
      <ToolbarBtn title="New (Ctrl+N)" onClick={() => { store.newModel(); ui.setStatusMessage('New model.'); }}>
        {/* New icon */}
        <svg width={14} height={14} viewBox="0 0 14 14">
          <rect x={1} y={1} width={9} height={12} fill="white" stroke="#333" strokeWidth={1} />
          <path d="M 7 1 L 10 1 L 10 4 L 7 4 Z" fill="#ccc" stroke="#333" strokeWidth={0.5} />
          <path d="M 7 1 L 10 4" fill="none" stroke="#333" strokeWidth={1} />
        </svg>
      </ToolbarBtn>
      <ToolbarBtn title="Open (Ctrl+O)" onClick={loadModel}>
        <svg width={14} height={14} viewBox="0 0 14 14">
          <path d="M 1 4 L 1 13 L 13 13 L 13 6 L 7 6 L 5 4 Z" fill="#f0c040" stroke="#888" strokeWidth={1} />
        </svg>
      </ToolbarBtn>
      <ToolbarBtn title="Save (Ctrl+S)" onClick={saveModel} disabled={!store.isDirty}>
        <svg width={14} height={14} viewBox="0 0 14 14">
          <rect x={1} y={1} width={12} height={12} fill="#6080c0" stroke="#333" strokeWidth={1} />
          <rect x={3} y={1} width={6} height={4} fill="#e0e8f0" stroke="#333" strokeWidth={0.5} />
          <rect x={3} y={8} width={8} height={4} fill="white" stroke="#333" strokeWidth={0.5} />
        </svg>
      </ToolbarBtn>

      <span className="toolbar-separator" />

      <ToolbarBtn title="Undo (Ctrl+Z)" onClick={() => store.undo()} disabled={store.historyIndex <= 0}>
        <svg width={14} height={14} viewBox="0 0 14 14">
          <path d="M 7 3 C 4 3 2 5 2 7 C 2 9 4 11 7 11 L 7 9 C 5 9 4 8 4 7 C 4 6 5 5 7 5 C 9 5 10 6 10 7 L 8 7 L 11 10 L 14 7 L 12 7 C 12 5 10 3 7 3 Z"
            fill="#333" />
        </svg>
      </ToolbarBtn>
      <ToolbarBtn title="Redo (Ctrl+Y)" onClick={() => store.redo()} disabled={store.historyIndex >= store.history.length - 1}>
        <svg width={14} height={14} viewBox="0 0 14 14">
          <path d="M 7 3 C 10 3 12 5 12 7 C 12 9 10 11 7 11 L 7 9 C 9 9 10 8 10 7 C 10 6 9 5 7 5 C 5 5 4 6 4 7 L 6 7 L 3 10 L 0 7 L 2 7 C 2 5 4 3 7 3 Z"
            fill="#333" />
        </svg>
      </ToolbarBtn>
    </div>
  );
}

function RunToolbar() {
  const run = useRunStore();
  const ui = useUIStore();
  const store = useModelStore();

  const handleRun = async () => {
    if (store.model.nodes.length === 0) {
      ui.setStatusMessage('No modules on canvas. Add modules before running.');
      return;
    }
    run.setStatus('running');
    ui.setStatusMessage('Simulation running...');

    try {
      const response = await fetch('/api/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: store.model, seed: 12345 }),
      });
      if (!response.ok) {
        const err = await response.json();
        run.setError(err.detail || 'Simulation failed');
        run.setStatus('error');
        ui.setStatusMessage(`Error: ${err.detail || 'Simulation failed'}`);
        return;
      }
      const result = await response.json();
      run.setResults(result.results);
      run.setEvents(result.events || []);
      run.setStatus('complete');
      ui.setStatusMessage('Simulation complete.');
    } catch (e) {
      const msg = 'Backend not reachable. Start the Python backend (cd backend && uvicorn app.main:app).';
      run.setError(msg);
      run.setStatus('error');
      ui.setStatusMessage(msg);
    }
  };

  const handleStop = () => {
    run.setStatus('idle');
    run.reset();
    ui.setStatusMessage('Simulation stopped.');
  };

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 1 }}>
      {/* Run Setup */}
      <ToolbarBtn title="Run Setup..." onClick={() => ui.openModuleDialog('RunSetup')}>
        <svg width={14} height={14} viewBox="0 0 14 14">
          <rect x={1} y={2} width={12} height={10} fill="white" stroke="#333" strokeWidth={1} />
          <line x1={3} y1={5} x2={11} y2={5} stroke="#333" strokeWidth={1} />
          <line x1={3} y1={8} x2={8} y2={8} stroke="#333" strokeWidth={1} />
        </svg>
      </ToolbarBtn>

      <span className="toolbar-separator" />

      {/* Go / Run */}
      <ToolbarBtn
        title="Go (F5)"
        onClick={handleRun}
        disabled={run.status === 'running'}
        active={run.status === 'running'}
      >
        <svg width={14} height={14} viewBox="0 0 14 14">
          <polygon points="3,2 11,7 3,12" fill={run.status === 'running' ? '#008000' : '#004400'} />
        </svg>
      </ToolbarBtn>

      {/* Fast Forward */}
      <ToolbarBtn title="Fast Forward" disabled={run.status !== 'running'}>
        <svg width={14} height={14} viewBox="0 0 14 14">
          <polygon points="1,2 7,7 1,12" fill="#333" />
          <polygon points="7,2 13,7 7,12" fill="#333" />
        </svg>
      </ToolbarBtn>

      {/* Pause */}
      <ToolbarBtn title="Pause" disabled={run.status !== 'running'}
        onClick={() => { run.setStatus('paused'); ui.setStatusMessage('Paused.'); }}>
        <svg width={14} height={14} viewBox="0 0 14 14">
          <rect x={2} y={2} width={4} height={10} fill="#333" />
          <rect x={8} y={2} width={4} height={10} fill="#333" />
        </svg>
      </ToolbarBtn>

      {/* Stop */}
      <ToolbarBtn title="Stop" disabled={run.status === 'idle'} onClick={handleStop}>
        <svg width={14} height={14} viewBox="0 0 14 14">
          <rect x={2} y={2} width={10} height={10} fill="#c00000" />
        </svg>
      </ToolbarBtn>

      {/* Reset */}
      <ToolbarBtn title="Reset" disabled={run.status === 'idle'} onClick={handleStop}>
        <svg width={14} height={14} viewBox="0 0 14 14">
          <path d="M 7 2 C 4.2 2 2 4.2 2 7 C 2 9.8 4.2 12 7 12 L 7 10 C 5.3 10 4 8.7 4 7 C 4 5.3 5.3 4 7 4 C 8.7 4 10 5.3 10 7 L 8 7 L 11 10 L 11 4 L 9 6 C 8.5 3.8 7.9 2 7 2 Z"
            fill="#333" />
        </svg>
      </ToolbarBtn>

      <span className="toolbar-separator" />

      {/* Step */}
      <ToolbarBtn title="Step (F10)" disabled={true}>
        <svg width={14} height={14} viewBox="0 0 14 14">
          <polygon points="2,2 8,7 2,12" fill="#333" />
          <rect x={9} y={2} width={3} height={10} fill="#333" />
        </svg>
      </ToolbarBtn>

      {/* Sim time display */}
      <div style={{
        marginLeft: 6,
        padding: '1px 6px',
        background: 'white',
        border: '1px solid var(--chrome-border)',
        borderTopColor: '#666',
        borderLeftColor: '#666',
        fontSize: 11,
        minWidth: 80,
        textAlign: 'right',
        fontFamily: 'monospace',
      }}>
        {run.status !== 'idle' ? `T = ${run.currentTime.toFixed(2)}` : 'T = 0.00'}
      </div>
    </div>
  );
}

export default function Toolbars() {
  return (
    <div style={{
      background: 'var(--chrome-bg)',
      borderBottom: '1px solid var(--chrome-border)',
      display: 'flex',
      alignItems: 'center',
      padding: '2px 4px',
      gap: 2,
      flexShrink: 0,
      flexWrap: 'wrap',
    }}>
      <StandardToolbar />
      <span className="toolbar-separator" style={{ height: 22 }} />
      <RunToolbar />
    </div>
  );
}

import { useModelStore, selectUndoLabel, selectRedoLabel } from '../store/modelStore';
import { useUIStore } from '../store/uiStore';
import { useRunStore } from '../store/runStore';
import { shortcut } from '../platform';
import * as cmd from '../commands';
import { useAnimStore } from '../animation/animStore';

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
  const undoLabel = useModelStore(selectUndoLabel);
  const redoLabel = useModelStore(selectRedoLabel);

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 1 }}>
      <ToolbarBtn title="New (Ctrl+N)" onClick={() => { cmd.newModel(); }}>
        {/* New icon */}
        <svg width={14} height={14} viewBox="0 0 14 14">
          <rect x={1} y={1} width={9} height={12} fill="white" stroke="#333" strokeWidth={1} />
          <path d="M 7 1 L 10 1 L 10 4 L 7 4 Z" fill="#ccc" stroke="#333" strokeWidth={0.5} />
          <path d="M 7 1 L 10 4" fill="none" stroke="#333" strokeWidth={1} />
        </svg>
      </ToolbarBtn>
      <ToolbarBtn title={`Open (${shortcut('O')})`} onClick={() => { cmd.openModel(); }}>
        <svg width={14} height={14} viewBox="0 0 14 14">
          <path d="M 1 4 L 1 13 L 13 13 L 13 6 L 7 6 L 5 4 Z" fill="#f0c040" stroke="#888" strokeWidth={1} />
        </svg>
      </ToolbarBtn>
      <ToolbarBtn title={`Save (${shortcut('S')})`} onClick={() => { cmd.saveModel(); }}>
        <svg width={14} height={14} viewBox="0 0 14 14">
          <rect x={1} y={1} width={12} height={12} fill="#6080c0" stroke="#333" strokeWidth={1} />
          <rect x={3} y={1} width={6} height={4} fill="#e0e8f0" stroke="#333" strokeWidth={0.5} />
          <rect x={3} y={8} width={8} height={4} fill="white" stroke="#333" strokeWidth={0.5} />
        </svg>
      </ToolbarBtn>

      <span className="toolbar-separator" />

      <ToolbarBtn title={undoLabel ? `Undo ${undoLabel} (${shortcut('Z')})` : 'Undo'} onClick={cmd.undo} disabled={!undoLabel}>
        <svg width={14} height={14} viewBox="0 0 14 14">
          <path d="M 7 3 C 4 3 2 5 2 7 C 2 9 4 11 7 11 L 7 9 C 5 9 4 8 4 7 C 4 6 5 5 7 5 C 9 5 10 6 10 7 L 8 7 L 11 10 L 14 7 L 12 7 C 12 5 10 3 7 3 Z"
            fill="#333" />
        </svg>
      </ToolbarBtn>
      <ToolbarBtn title={redoLabel ? `Redo ${redoLabel} (${shortcut('Z', { shift: true })})` : 'Redo'} onClick={cmd.redo} disabled={!redoLabel}>
        <svg width={14} height={14} viewBox="0 0 14 14">
          <path d="M 7 3 C 10 3 12 5 12 7 C 12 9 10 11 7 11 L 7 9 C 9 9 10 8 10 7 C 10 6 9 5 7 5 C 5 5 4 6 4 7 L 6 7 L 3 10 L 0 7 L 2 7 C 2 5 4 3 7 3 Z"
            fill="#333" />
        </svg>
      </ToolbarBtn>
    </div>
  );
}

function RunToolbar() {
  const status = useRunStore(s => s.status);
  const results = useRunStore(s => s.results);
  const speed = useRunStore(s => s.speed);
  const setSpeed = useRunStore(s => s.setSpeed);
  const animTime = useAnimStore(s => s.snapshot?.time);
  const ui = useUIStore();
  const running = status === 'running';
  const animating = status === 'animating';
  const inRun = animating || status === 'paused';
  const clock = inRun ? (animTime ?? 0) : results ? results.endTimes[0] : 0;
  const unit = results?.baseTimeUnit ?? '';

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 1 }}>
      <ToolbarBtn title="Run Setup..." onClick={() => ui.openModuleDialog('RunSetup')} disabled={inRun || running}>
        <svg width={14} height={14} viewBox="0 0 14 14">
          <rect x={1} y={2} width={12} height={10} fill="white" stroke="#333" strokeWidth={1} />
          <line x1={3} y1={5} x2={11} y2={5} stroke="#333" strokeWidth={1} />
          <line x1={3} y1={8} x2={8} y2={8} stroke="#333" strokeWidth={1} />
        </svg>
      </ToolbarBtn>

      <span className="toolbar-separator" />

      <ToolbarBtn title="Go (F5)" onClick={() => { cmd.runSimulation(); }} disabled={running || animating} active={animating}>
        <svg width={14} height={14} viewBox="0 0 14 14"><polygon points="3,2 11,7 3,12" fill={animating ? '#008000' : '#004400'} /></svg>
      </ToolbarBtn>
      <ToolbarBtn title="Step (F10)" onClick={() => { cmd.stepSimulation(); }} disabled={running}>
        <svg width={14} height={14} viewBox="0 0 14 14">
          <polygon points="2,2 8,7 2,12" fill="#333" /><rect x={9} y={2} width={3} height={10} fill="#333" />
        </svg>
      </ToolbarBtn>
      <ToolbarBtn title="Fast-Forward" onClick={() => { cmd.fastForward(); }} disabled={running}>
        <svg width={14} height={14} viewBox="0 0 14 14">
          <polygon points="1,2 7,7 1,12" fill="#333" /><polygon points="7,2 13,7 7,12" fill="#333" />
        </svg>
      </ToolbarBtn>
      <ToolbarBtn title="Pause (Esc)" onClick={cmd.pauseSimulation} disabled={!animating}>
        <svg width={14} height={14} viewBox="0 0 14 14">
          <rect x={2} y={2} width={4} height={10} fill="#333" /><rect x={8} y={2} width={4} height={10} fill="#333" />
        </svg>
      </ToolbarBtn>
      <ToolbarBtn title="End" onClick={cmd.endSimulation} disabled={!inRun}>
        <svg width={14} height={14} viewBox="0 0 14 14"><rect x={2} y={2} width={10} height={10} fill="#c00000" /></svg>
      </ToolbarBtn>

      <span className="toolbar-separator" />

      <ToolbarBtn title="Reports" onClick={cmd.showReport} disabled={!results || inRun}>
        <svg width={14} height={14} viewBox="0 0 14 14">
          <rect x={2} y={1} width={10} height={12} fill="white" stroke="#333" strokeWidth={1} />
          <rect x={4} y={7} width={1.5} height={4} fill="#1a5fb4" />
          <rect x={6.5} y={5} width={1.5} height={6} fill="#1a5fb4" />
          <rect x={9} y={3} width={1.5} height={8} fill="#1a5fb4" />
        </svg>
      </ToolbarBtn>

      <label title="Animation speed: simulated time per real second" style={{ display: 'flex', alignItems: 'center', gap: 3, marginLeft: 6, fontSize: 10 }}>
        Speed
        <input
          type="range" min={-2} max={5} step={0.05} aria-label="Animation speed"
          value={Math.log10(Math.max(0.01, speed))}
          onChange={e => setSpeed(10 ** Number(e.target.value))}
          style={{ width: 80 }}
        />
        <span style={{ minWidth: 70, fontFamily: 'monospace' }}>{formatSpeed(speed)}{unit ? ` ${unit.slice(0, 3).toLowerCase()}/s` : '/s'}</span>
      </label>

      <div
        data-testid="sim-clock"
        title={results ? `Simulation time (${results.baseTimeUnit})` : 'Simulation time'}
        style={{
          marginLeft: 6, padding: '1px 6px', background: 'white',
          border: '1px solid var(--chrome-border)', borderTopColor: '#666', borderLeftColor: '#666',
          fontSize: 11, minWidth: 90, textAlign: 'right', fontFamily: 'monospace',
        }}
      >
        {running ? 'Running…' : `T = ${clock.toFixed(2)}`}
      </div>
    </div>
  );
}

function formatSpeed(v: number): string {
  if (v >= 100) return v.toFixed(0);
  if (v >= 1) return v.toFixed(1);
  return v.toPrecision(2);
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

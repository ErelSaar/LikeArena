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

const I = ({ children }: { children: React.ReactNode }) => <svg width={16} height={16} viewBox="0 0 16 16">{children}</svg>;
const Sep = () => <span className="toolbar-separator" />;

function StandardToolbar() {
  const undoLabel = useModelStore(selectUndoLabel);
  const redoLabel = useModelStore(selectRedoLabel);
  const hasSelection = useModelStore(s => s.selectedNodeIds.length > 0);
  const hasAny = useModelStore(s => s.selectedNodeIds.length + s.selectedEdgeIds.length > 0);
  const hasClipboard = useModelStore(s => !!s.clipboard?.nodes.length);
  const ui = useUIStore();
  const zoomPct = Math.round(ui.zoom * 100);

  return (
    <div className="toolbar-group" aria-label="Standard toolbar">
      <ToolbarBtn title="New (Ctrl+N)" onClick={() => { cmd.newModel(); }}>
        <I><rect x={3} y={1.5} width={9} height={13} fill="white" stroke="#333" /><path d="M9 1.5 L12 4.5 L9 4.5 Z" fill="#ccc" stroke="#333" strokeWidth={0.6} /></I>
      </ToolbarBtn>
      <ToolbarBtn title={`Open (${shortcut('O')})`} onClick={() => { cmd.openModel(); }}>
        <I><path d="M1 5 L1 14 L14 14 L14 7 L7 7 L5 5 Z" fill="#f0c040" stroke="#888" /></I>
      </ToolbarBtn>
      <ToolbarBtn title={`Save (${shortcut('S')})`} onClick={() => { cmd.saveModel(); }}>
        <I><rect x={1.5} y={1.5} width={13} height={13} fill="#6080c0" stroke="#333" /><rect x={4} y={1.5} width={7} height={4.5} fill="#e0e8f0" stroke="#333" strokeWidth={0.5} /><rect x={4} y={9} width={8} height={5} fill="white" stroke="#333" strokeWidth={0.5} /></I>
      </ToolbarBtn>
      <ToolbarBtn title="Print" onClick={cmd.printFlowchart}>
        <I><rect x={4} y={1.5} width={8} height={5} fill="white" stroke="#333" /><rect x={1.5} y={6} width={13} height={6} fill="#bbb" stroke="#333" /><rect x={4} y={10} width={8} height={4.5} fill="white" stroke="#333" /></I>
      </ToolbarBtn>
      <Sep />
      <ToolbarBtn title={`Cut (${shortcut('X')})`} onClick={cmd.cut} disabled={!hasSelection}>
        <I><circle cx={4.5} cy={12} r={2.2} fill="none" stroke="#333" /><circle cx={11.5} cy={12} r={2.2} fill="none" stroke="#333" /><path d="M5.5 10 L11 2 M10.5 10 L5 2" stroke="#333" /></I>
      </ToolbarBtn>
      <ToolbarBtn title={`Copy (${shortcut('C')})`} onClick={cmd.copy} disabled={!hasSelection}>
        <I><rect x={2} y={2} width={8} height={9} fill="white" stroke="#333" /><rect x={6} y={5} width={8} height={9} fill="white" stroke="#333" /></I>
      </ToolbarBtn>
      <ToolbarBtn title={`Paste (${shortcut('V')})`} onClick={cmd.paste} disabled={!hasClipboard}>
        <I><rect x={2} y={3} width={9} height={11} fill="#d9b36c" stroke="#333" /><rect x={5} y={1.5} width={3} height={3} fill="#888" /><rect x={7} y={7} width={7} height={7.5} fill="white" stroke="#333" /></I>
      </ToolbarBtn>
      <ToolbarBtn title="Delete (Del)" onClick={cmd.deleteSelection} disabled={!hasAny}>
        <I><path d="M3 3 L13 13 M13 3 L3 13" stroke="#c00" strokeWidth={2} /></I>
      </ToolbarBtn>
      <Sep />
      <ToolbarBtn title={undoLabel ? `Undo ${undoLabel} (${shortcut('Z')})` : 'Undo'} onClick={cmd.undo} disabled={!undoLabel}>
        <I><path d="M5 4 L1.5 7 L5 10 M2 7 L10 7 C13 7 14 9 14 11 C14 13 12 14 10 14" fill="none" stroke="#333" strokeWidth={1.6} /></I>
      </ToolbarBtn>
      <ToolbarBtn title={redoLabel ? `Redo ${redoLabel} (${shortcut('Z', { shift: true })})` : 'Redo'} onClick={cmd.redo} disabled={!redoLabel}>
        <I><path d="M11 4 L14.5 7 L11 10 M14 7 L6 7 C3 7 2 9 2 11 C2 13 4 14 6 14" fill="none" stroke="#333" strokeWidth={1.6} /></I>
      </ToolbarBtn>
      <Sep />
      <ToolbarBtn title="Zoom In" onClick={cmd.zoomIn}>
        <I><circle cx={6.5} cy={6.5} r={4.5} fill="white" stroke="#333" /><path d="M10 10 L14.5 14.5" stroke="#333" strokeWidth={2} /><path d="M4.5 6.5 H8.5 M6.5 4.5 V8.5" stroke="#333" /></I>
      </ToolbarBtn>
      <ToolbarBtn title="Zoom Out" onClick={cmd.zoomOut}>
        <I><circle cx={6.5} cy={6.5} r={4.5} fill="white" stroke="#333" /><path d="M10 10 L14.5 14.5" stroke="#333" strokeWidth={2} /><path d="M4.5 6.5 H8.5" stroke="#333" /></I>
      </ToolbarBtn>
      <ToolbarBtn title="View All (fit the model)" onClick={cmd.zoomFit}>
        <I><rect x={2} y={2} width={12} height={12} fill="none" stroke="#333" strokeDasharray="2 1.5" /><rect x={5} y={5} width={6} height={6} fill="#c8d8f0" stroke="#333" /></I>
      </ToolbarBtn>
      <select aria-label="Zoom" title="Zoom" value={[25, 50, 75, 100, 150, 200, 300].includes(zoomPct) ? zoomPct : ''}
        onChange={e => cmd.zoomTo(Number(e.target.value) / 100)} style={{ fontSize: 10, height: 20, width: 58 }}>
        {![25, 50, 75, 100, 150, 200, 300].includes(zoomPct) && <option value="">{zoomPct}%</option>}
        {[25, 50, 75, 100, 150, 200, 300].map(z => <option key={z} value={z}>{z}%</option>)}
      </select>
      <ToolbarBtn title="Grid" onClick={() => ui.setShowGrid(!ui.showGrid)} active={ui.showGrid}>
        <I>{[3, 7, 11].map(x => [3, 7, 11].map(y => <circle key={`${x}${y}`} cx={x + 1} cy={y + 1} r={1} fill="#333" />))}</I>
      </ToolbarBtn>
      <ToolbarBtn title="Snap to Grid" onClick={() => ui.setSnapToGrid(!ui.snapToGrid)} active={ui.snapToGrid}>
        <I><path d="M3 13 L3 6 A5 5 0 0 1 13 6 L13 13" fill="none" stroke="#c00" strokeWidth={2.5} /><rect x={1.5} y={11} width={3.5} height={3} fill="#999" /><rect x={11} y={11} width={3.5} height={3} fill="#999" /></I>
      </ToolbarBtn>
      <Sep />
      <ToolbarBtn title="Find (module by name)" onClick={cmd.openFind}>
        <I><circle cx={6.5} cy={6.5} r={4.5} fill="#e8f0ff" stroke="#1a3a6e" strokeWidth={1.5} /><path d="M10 10 L14.5 14.5" stroke="#1a3a6e" strokeWidth={2.2} /></I>
      </ToolbarBtn>
      <ToolbarBtn title="Check Model (F4)" onClick={() => { cmd.checkModel(); }}>
        <I><rect x={2} y={1.5} width={11} height={13} fill="white" stroke="#333" /><path d="M4.5 8 L7 11 L12 4" fill="none" stroke="#2a8a2a" strokeWidth={2} /></I>
      </ToolbarBtn>
    </div>
  );
}

function ArrangeToolbar() {
  const multi = useModelStore(s => s.selectedNodeIds.length > 1);
  const one = useModelStore(s => s.selectedNodeIds.length > 0);
  return (
    <div className="toolbar-group" aria-label="Arrange toolbar">
      <ToolbarBtn title="Align Left" onClick={() => cmd.align('left')} disabled={!multi}>
        <I><path d="M2 1 V15" stroke="#333" /><rect x={3} y={3} width={9} height={3.5} fill="#c8d8f0" stroke="#333" /><rect x={3} y={9.5} width={6} height={3.5} fill="#c8d8f0" stroke="#333" /></I>
      </ToolbarBtn>
      <ToolbarBtn title="Align Center" onClick={() => cmd.align('center')} disabled={!multi}>
        <I><path d="M8 1 V15" stroke="#333" /><rect x={3} y={3} width={10} height={3.5} fill="#c8d8f0" stroke="#333" /><rect x={5} y={9.5} width={6} height={3.5} fill="#c8d8f0" stroke="#333" /></I>
      </ToolbarBtn>
      <ToolbarBtn title="Align Top" onClick={() => cmd.align('top')} disabled={!multi}>
        <I><path d="M1 2 H15" stroke="#333" /><rect x={3} y={3} width={3.5} height={9} fill="#c8d8f0" stroke="#333" /><rect x={9.5} y={3} width={3.5} height={6} fill="#c8d8f0" stroke="#333" /></I>
      </ToolbarBtn>
      <ToolbarBtn title="Align Middle" onClick={() => cmd.align('middle')} disabled={!multi}>
        <I><path d="M1 8 H15" stroke="#333" /><rect x={3} y={3} width={3.5} height={10} fill="#c8d8f0" stroke="#333" /><rect x={9.5} y={5} width={3.5} height={6} fill="#c8d8f0" stroke="#333" /></I>
      </ToolbarBtn>
      <ToolbarBtn title="Distribute Horizontally" onClick={() => cmd.align('distribute-h')} disabled={!multi}>
        <I>{[1.5, 6.5, 11.5].map(x => <rect key={x} x={x} y={4} width={3} height={8} fill="#c8d8f0" stroke="#333" />)}</I>
      </ToolbarBtn>
      <ToolbarBtn title="Distribute Vertically" onClick={() => cmd.align('distribute-v')} disabled={!multi}>
        <I>{[1.5, 6.5, 11.5].map(y => <rect key={y} x={4} y={y} width={8} height={3} fill="#c8d8f0" stroke="#333" />)}</I>
      </ToolbarBtn>
      <ToolbarBtn title="Bring to Front" onClick={() => cmd.changeOrder(true)} disabled={!one}>
        <I><rect x={1.5} y={1.5} width={8} height={8} fill="#ddd" stroke="#888" /><rect x={6} y={6} width={8.5} height={8.5} fill="#4a78c2" stroke="#333" /></I>
      </ToolbarBtn>
      <ToolbarBtn title="Send to Back" onClick={() => cmd.changeOrder(false)} disabled={!one}>
        <I><rect x={6} y={6} width={8.5} height={8.5} fill="#ddd" stroke="#888" /><rect x={1.5} y={1.5} width={8} height={8} fill="#4a78c2" stroke="#333" /></I>
      </ToolbarBtn>
    </div>
  );
}

function DrawToolbar() {
  const colors = useUIStore(s => s.drawColors);
  return (
    <div className="toolbar-group" aria-label="Draw toolbar">
      <span className="toolbar-label">Draw</span>
      <ToolbarBtn title="Line" onClick={() => cmd.addAnnotation('Line')}><I><path d="M2 13 L14 3" stroke="#333" strokeWidth={1.6} /></I></ToolbarBtn>
      <ToolbarBtn title="Box" onClick={() => cmd.addAnnotation('Box')}><I><rect x={2} y={3.5} width={12} height={9} fill="white" stroke="#333" strokeWidth={1.4} /></I></ToolbarBtn>
      <ToolbarBtn title="Ellipse" onClick={() => cmd.addAnnotation('Ellipse')}><I><ellipse cx={8} cy={8} rx={6.5} ry={4.5} fill="white" stroke="#333" strokeWidth={1.4} /></I></ToolbarBtn>
      <ToolbarBtn title="Text" onClick={() => cmd.addAnnotation('Text')}><I><text x={3} y={13} fontSize={13} fontFamily="serif" fontWeight="bold">A</text></I></ToolbarBtn>
      <label title="Line Color (also applied to selected shapes)" className="toolbar-label">Line
        <input type="color" className="toolbar-color" aria-label="Line Color" value={colors.line} onChange={e => cmd.applyDrawColor('line', e.target.value)} />
      </label>
      <label title="Fill Color (also applied to selected shapes)" className="toolbar-label">Fill
        <input type="color" className="toolbar-color" aria-label="Fill Color" value={colors.fill} onChange={e => cmd.applyDrawColor('fill', e.target.value)} />
      </label>
      <label title="Text Color (also applied to selected text)" className="toolbar-label">Text
        <input type="color" className="toolbar-color" aria-label="Text Color" value={colors.text} onChange={e => cmd.applyDrawColor('text', e.target.value)} />
      </label>
    </div>
  );
}

function AnimateToolbar() {
  return (
    <div className="toolbar-group" aria-label="Animate toolbar">
      <span className="toolbar-label">Animate</span>
      <ToolbarBtn title="Clock" onClick={() => cmd.addAnnotation('Clock')}>
        <I><circle cx={8} cy={8} r={6.5} fill="white" stroke="#333" strokeWidth={1.4} /><path d="M8 3.5 V8 L11 10" fill="none" stroke="#333" strokeWidth={1.4} /></I>
      </ToolbarBtn>
      <ToolbarBtn title="Date" onClick={() => cmd.addAnnotation('Date')}>
        <I><rect x={2} y={3} width={12} height={11} fill="white" stroke="#333" /><rect x={2} y={3} width={12} height={3} fill="#c00" /><text x={8} y={13} fontSize={6.5} textAnchor="middle">31</text></I>
      </ToolbarBtn>
      <ToolbarBtn title="Variable" onClick={() => cmd.addAnnotation('Variable')}>
        <I><rect x={1.5} y={4} width={13} height={8} fill="white" stroke="#333" /><text x={8} y={10.5} fontSize={6.5} textAnchor="middle" fontFamily="monospace">12.3</text></I>
      </ToolbarBtn>
      <ToolbarBtn title="Level" onClick={() => cmd.addAnnotation('Level')}>
        <I><rect x={5} y={1.5} width={6} height={13} fill="white" stroke="#333" /><rect x={5} y={7} width={6} height={7.5} fill="#4a78c2" /></I>
      </ToolbarBtn>
      <ToolbarBtn title="Plot" onClick={() => cmd.addAnnotation('Plot')}>
        <I><path d="M2 1.5 V14 H15" fill="none" stroke="#333" /><path d="M3 12 L6 8 L9 10 L14 3" fill="none" stroke="#d62728" strokeWidth={1.4} /></I>
      </ToolbarBtn>
      <ToolbarBtn title="Histogram" onClick={() => cmd.addAnnotation('Histogram')}>
        <I><path d="M1.5 14.5 H15" stroke="#333" />{[[2, 9], [5, 5], [8, 2.5], [11, 7]].map(([x, y]) => <rect key={x} x={x} y={y} width={2.6} height={14 - y} fill="#4a78c2" />)}</I>
      </ToolbarBtn>
      <ToolbarBtn title="Queue" onClick={() => cmd.addAnnotation('AnimQueue')}>
        <I><path d="M1 11 H15" stroke="#333" />{[4, 8, 12].map(x => <circle key={x} cx={x} cy={8} r={1.8} fill="#1f77b4" />)}</I>
      </ToolbarBtn>
      <ToolbarBtn title="Resource" onClick={() => cmd.addAnnotation('AnimResource')}>
        <I><rect x={3} y={2} width={10} height={10} fill="#43a047" stroke="#333" /><path d="M3 14.5 H13" stroke="#333" /></I>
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
    <div style={{ background: 'var(--chrome-bg)', borderBottom: '1px solid var(--chrome-border)', padding: '2px 4px', flexShrink: 0 }}>
      <div className="toolbar-row">
        <StandardToolbar />
        <Sep />
        <RunToolbar />
      </div>
      <div className="toolbar-row" style={{ borderTop: '1px solid #c8c8c8', marginTop: 2, paddingTop: 2 }}>
        <DrawToolbar />
        <Sep />
        <AnimateToolbar />
        <Sep />
        <ArrangeToolbar />
      </div>
    </div>
  );
}

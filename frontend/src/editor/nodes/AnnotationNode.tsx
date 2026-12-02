import { NodeResizer, type NodeProps } from '@xyflow/react';
import { useAnimStore } from '../../animation/animStore';
import { useRunStore } from '../../store/runStore';
import { useModelStore } from '../../store/modelStore';
import { formatClock, formatDate, num, queueModules, timeHistogram, valueAt } from '../../animation/annotations';
import type { AnnotationConfig, ModuleType, TimeUnit } from '../../modules/types';

// Animate toolbar objects (Clock, Date, Variable, Level, Plot, Histogram,
// Queue, Resource) and Draw toolbar shapes (Line, Box, Ellipse, Text).
// Animate objects read the animation snapshot, so they show the value at the
// current simulated time.

const RESIZABLE = new Set<ModuleType>(['Level', 'Plot', 'Histogram', 'Line', 'Box', 'Ellipse', 'Text', 'Variable', 'AnimQueue']);

function useBaseUnit(): { unit: TimeUnit; hpd: number } {
  const resultsUnit = useRunStore(s => s.results?.baseTimeUnit);
  const rs = useModelStore(s => s.model.runSetup);
  return { unit: (resultsUnit ?? rs.baseTimeUnit ?? rs.timeUnit) as TimeUnit, hpd: rs.hoursPerDay || 24 };
}

function fmt(v: number | null, decimals = 2): string {
  if (v === null) return '0';
  return Number.isInteger(v) && decimals > 0 ? String(v) : v.toFixed(Math.max(0, Math.min(6, decimals)));
}

export default function AnnotationNode({ id, type, data, selected }: NodeProps) {
  const c = data.config as AnnotationConfig;
  const t = type as ModuleType;
  const snap = useAnimStore(s => s.snapshot);
  const model = useModelStore(s => s.model);
  const { unit, hpd } = useBaseUnit();
  const time = snap?.time ?? 0;
  const w = c.width ?? 100;
  const h = c.height ?? 40;
  const store = useModelStore.getState;

  const resizer = RESIZABLE.has(t) && (
    <NodeResizer
      isVisible={selected}
      minWidth={20}
      minHeight={t === 'Line' ? 6 : 16}
      lineStyle={{ borderColor: '#0078d4' }}
      handleStyle={{ width: 7, height: 7 }}
      onResizeStart={() => store().beginTransaction()}
      onResize={(_e, p) => store().applyTransient(d => {
        const n = d.nodes.find(x => x.id === id);
        if (!n) return;
        n.position = { x: Math.round(p.x), y: Math.round(p.y) };
        const cfg = n.config as AnnotationConfig;
        cfg.width = Math.round(p.width);
        cfg.height = Math.round(p.height);
      })}
      onResizeEnd={() => store().endTransaction(`Resize ${c.name}`)}
    />
  );
  const frame: React.CSSProperties = {
    width: w, height: h, position: 'relative', boxSizing: 'border-box',
    outline: selected ? '1px dashed #0078d4' : undefined, outlineOffset: 2,
  };
  const panel: React.CSSProperties = { ...frame, background: 'white', border: '1px solid #555', fontFamily: 'Arial, sans-serif' };

  switch (t) {
    case 'Clock':
    case 'Date': {
      const text = t === 'Clock'
        ? formatClock(time, unit, c.startTime, c.format, hpd)
        : formatDate(time, unit, c.startDate, c.startTime, hpd);
      return (
        <div style={{ ...panel, background: '#10233f', color: '#7CFC00', display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontFamily: 'monospace', fontSize: Math.min(22, h * 0.55), borderRadius: 4 }} data-testid={`anim-${id}`} title={c.name}>
          {text}
        </div>
      );
    }
    case 'Variable': {
      const v = valueAt(snap?.watch[`${id}:0`], time);
      return (
        <div style={{ ...panel, display: 'flex', alignItems: 'center', justifyContent: 'flex-end', paddingRight: 6,
          fontSize: c.fontSize ?? 16, color: c.color ?? '#000', fontFamily: 'monospace' }} data-testid={`anim-${id}`} title={`${c.name}: ${c.expression}`}>
          {resizer}{fmt(v, c.decimals ?? 2)}
        </div>
      );
    }
    case 'Level': {
      const v = valueAt(snap?.watch[`${id}:0`], time) ?? 0;
      const lo = num(c.min, 0), hi = num(c.max, 10);
      const frac = hi > lo ? Math.min(1, Math.max(0, (v - lo) / (hi - lo))) : 0;
      return (
        <div style={{ ...panel }} data-testid={`anim-${id}`} data-value={v} title={`${c.name}: ${c.expression}`}>
          {resizer}
          <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: `${frac * 100}%`, background: c.fill ?? '#4a78c2' }} />
          <div style={{ position: 'absolute', top: 2, left: 0, right: 0, textAlign: 'center', fontSize: 9 }}>{fmt(v, 1)}</div>
        </div>
      );
    }
    case 'Plot': {
      const series = c.series ?? [];
      const end = num(c.timeRange, 0) || Math.max(time, useRunStore.getState().results?.endTimes[0] ?? 0, 1);
      const all = series.flatMap((_, i) => snap?.watch[`${id}:${i}`]?.v ?? []);
      const yMin = num(c.yMin, all.length ? Math.min(0, ...all) : 0);
      const yMax = num(c.yMax, all.length ? Math.max(1, ...all) * 1.1 : 1);
      const PADL = 26, PADB = 14;
      const X = (x: number) => PADL + (x / end) * (w - PADL - 4);
      const Y = (y: number) => h - PADB - ((y - yMin) / (yMax - yMin || 1)) * (h - PADB - 6);
      return (
        <div style={panel} data-testid={`anim-${id}`} title={c.name}>
          {resizer}
          <svg width={w - 2} height={h - 2}>
            <line x1={PADL} y1={4} x2={PADL} y2={h - PADB} stroke="#888" />
            <line x1={PADL} y1={h - PADB} x2={w - 4} y2={h - PADB} stroke="#888" />
            <text x={PADL - 3} y={10} fontSize={8} textAnchor="end">{+yMax.toFixed(2)}</text>
            <text x={PADL - 3} y={h - PADB} fontSize={8} textAnchor="end">{+yMin.toFixed(2)}</text>
            <text x={w - 6} y={h - 3} fontSize={8} textAnchor="end">{+end.toFixed(1)}</text>
            {series.map((s, i) => {
              const ser = snap?.watch[`${id}:${i}`];
              if (!ser) return null;
              const pts: string[] = [];
              for (let k = 0; k < ser.t.length && ser.t[k] <= time && ser.t[k] <= end; k++) {
                if (k > 0) pts.push(`${X(ser.t[k])},${Y(ser.v[k - 1])}`);   // step plot: value holds until it changes
                pts.push(`${X(ser.t[k])},${Y(ser.v[k])}`);
              }
              if (pts.length) pts.push(`${X(Math.min(time, end))},${Y(valueAt(ser, time) ?? 0)}`);
              return <polyline key={i} points={pts.join(' ')} fill="none" stroke={s.color || '#1f77b4'} strokeWidth={1.5} data-testid="plot-line" />;
            })}
          </svg>
          <div style={{ position: 'absolute', top: 2, left: PADL + 4, fontSize: 9, color: '#333' }}>{c.name}</div>
        </div>
      );
    }
    case 'Histogram': {
      const lo = num(c.min, 0), hi = num(c.max, 10), cells = Math.max(1, Math.round(num(c.cells, 10)));
      const bins = timeHistogram(snap?.watch[`${id}:0`], time, lo, hi, cells);
      const peak = Math.max(0.0001, ...bins);
      const bw = (w - 12) / cells;
      return (
        <div style={panel} data-testid={`anim-${id}`} title={`${c.name}: ${c.expression}`}>
          {resizer}
          <svg width={w - 2} height={h - 2}>
            {bins.map((b, i) => (
              <rect key={i} x={6 + i * bw + 1} y={h - 16 - (b / peak) * (h - 30)} width={Math.max(1, bw - 2)} height={(b / peak) * (h - 30)} fill="#4a78c2" />
            ))}
            <line x1={4} y1={h - 16} x2={w - 4} y2={h - 16} stroke="#888" />
            <text x={6} y={h - 5} fontSize={8}>{lo}</text>
            <text x={w - 6} y={h - 5} fontSize={8} textAnchor="end">{hi}</text>
          </svg>
          <div style={{ position: 'absolute', top: 2, left: 6, fontSize: 9, color: '#333' }}>{c.name}</div>
        </div>
      );
    }
    case 'AnimQueue': {
      const mid = queueModules(model)[c.queueName ?? ''];
      const ids = (mid && snap?.queues[mid]) || [];
      return (
        <div style={{ ...frame, borderBottom: '2px solid #555' }} data-testid={`anim-${id}`} data-count={ids.length} title={c.queueName}>
          {resizer}
          <svg width={w} height={h}>
            {ids.slice(0, Math.floor((w - 10) / 9)).map((eid, k) => (
              <circle key={eid} cx={w - 6 - k * 9} cy={h / 2} r={3.5} fill="#1f77b4" stroke="#222" strokeWidth={0.6} />
            ))}
          </svg>
          <div style={{ position: 'absolute', left: 0, top: h + 2, fontSize: 9, color: '#555', whiteSpace: 'nowrap' }}>{c.queueName || 'Queue: (not set)'}</div>
        </div>
      );
    }
    case 'AnimResource': {
      const r = snap?.resources[c.resourceName ?? ''];
      const state = !r ? 'idle' : r.failed ? 'failed' : r.capacity === 0 ? 'inactive' : r.busy > 0 ? 'busy' : 'idle';
      const color = { idle: '#ffffff', busy: '#43a047', failed: '#e53935', inactive: '#bdbdbd' }[state];
      return (
        <div style={{ ...frame, display: 'flex', flexDirection: 'column', alignItems: 'center' }} data-testid={`anim-${id}`} data-state={state}>
          <div style={{ width: Math.min(w, h) - 18, height: Math.min(w, h) - 18, background: color, border: '2px solid #333', borderRadius: 3 }} />
          <div style={{ fontSize: 9, whiteSpace: 'nowrap' }}>{c.resourceName || '(resource)'} {r ? `${r.busy}/${Number.isFinite(r.capacity) ? r.capacity : '∞'}` : ''}</div>
        </div>
      );
    }
    case 'Line': {
      const o = c.orientation ?? 'Horizontal';
      const [x1, y1, x2, y2] = o === 'Vertical' ? [w / 2, 0, w / 2, h] : o === 'Diagonal Down' ? [0, 0, w, h] : o === 'Diagonal Up' ? [0, h, w, 0] : [0, h / 2, w, h / 2];
      return (
        <div style={frame} data-testid={`draw-${id}`}>
          {resizer}
          <svg width={w} height={h} style={{ overflow: 'visible' }}>
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={c.stroke ?? '#333'} strokeWidth={c.strokeWidth ?? 2} />
          </svg>
        </div>
      );
    }
    case 'Box':
    case 'Ellipse': {
      const sw = c.strokeWidth ?? 1;
      return (
        <div style={frame} data-testid={`draw-${id}`}>
          {resizer}
          <svg width={w} height={h} style={{ overflow: 'visible' }}>
            {t === 'Box'
              ? <rect x={sw / 2} y={sw / 2} width={w - sw} height={h - sw} fill={c.fill ?? '#fff'} stroke={c.stroke ?? '#333'} strokeWidth={sw} />
              : <ellipse cx={w / 2} cy={h / 2} rx={(w - sw) / 2} ry={(h - sw) / 2} fill={c.fill ?? '#fff'} stroke={c.stroke ?? '#333'} strokeWidth={sw} />}
          </svg>
        </div>
      );
    }
    case 'Text':
      return (
        <div style={{ ...frame, fontSize: c.fontSize ?? 14, color: c.color ?? '#000', whiteSpace: 'pre', fontFamily: 'Arial, sans-serif' }} data-testid={`draw-${id}`}>
          {resizer}{c.text}
        </div>
      );
    default:
      return null;
  }
}

import { useMemo, useRef, useState } from 'react';
import { useRunStore, type HistogramBin } from '../store/runStore';
import {
  SECTIONS, STAT_COLUMNS, cells, fmt, repNames, repValue, rowsWith, toCsv, toReplicationCsv, type RepValues,
} from './reportData';
import { useModelStore } from '../store/modelStore';

// ---------------------------------------------------------------------------
// Arena-style "Category Overview" report: for every statistic the average over
// replications, the 95% half width and the minimum / maximum replication
// average. "Category by Replication" shows one replication's values. Exportable
// to CSV and printable.
// ---------------------------------------------------------------------------

const REPORT_BTN: React.CSSProperties = { fontSize: 10, padding: '0 8px', color: '#000', background: '#f0f0f0', opacity: 1 };

function downloadCsv(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function Histogram({ title, bins, mode, unit }: { title: string; bins: HistogramBin[]; mode: 'count' | 'percent'; unit?: string }) {
  const W = 420, H = 130, PAD_L = 36, PAD_B = 28;
  const values = bins.map(b => (mode === 'count' ? b.count ?? 0 : b.percent ?? 0));
  const max = Math.max(...values, 1e-9);
  const bw = (W - PAD_L - 4) / bins.length;
  const label = (b: HistogramBin) => (b.from === b.to ? `${+b.from.toFixed(2)}` : `${+b.from.toFixed(2)}–${+b.to.toFixed(2)}`);
  return (
    <figure className="report-histogram" style={{ margin: '6px 0 12px' }}>
      <figcaption style={{ fontWeight: 'bold', fontSize: 11, marginBottom: 2 }}>{title}</figcaption>
      <svg width={W} height={H} role="img" aria-label={title} style={{ background: 'white', border: '1px solid #ddd' }}>
        <line x1={PAD_L} y1={4} x2={PAD_L} y2={H - PAD_B} stroke="#888" />
        <line x1={PAD_L} y1={H - PAD_B} x2={W - 2} y2={H - PAD_B} stroke="#888" />
        <text x={PAD_L - 4} y={10} fontSize={9} textAnchor="end">{mode === 'percent' ? `${max.toFixed(0)}%` : max}</text>
        <text x={PAD_L - 4} y={H - PAD_B} fontSize={9} textAnchor="end">0</text>
        {bins.map((b, i) => {
          const h = (values[i] / max) * (H - PAD_B - 8);
          return (
            <g key={i}>
              <rect x={PAD_L + i * bw + 1} y={H - PAD_B - h} width={Math.max(1, bw - 2)} height={h} fill="#4a78c2">
                <title>{`${label(b)}: ${mode === 'percent' ? `${values[i].toFixed(2)}%` : values[i]}`}</title>
              </rect>
              {(bins.length <= 12 || i % Math.ceil(bins.length / 6) === 0) && (
                <text x={PAD_L + i * bw + bw / 2} y={H - PAD_B + 11} fontSize={8} textAnchor="middle">
                  {b.from === b.to ? +b.from.toFixed(2) : +b.from.toFixed(1)}
                </text>
              )}
            </g>
          );
        })}
        <text x={(W + PAD_L) / 2} y={H - 4} fontSize={9} textAnchor="middle" fill="#555">
          {unit ?? ''}{mode === 'percent' ? ' (% of time)' : ' (observations)'}
        </text>
      </svg>
    </figure>
  );
}

export default function ReportView() {
  const status = useRunStore(s => s.status);
  const results = useRunStore(s => s.results);
  const reportOpen = useRunStore(s => s.reportOpen);
  const warnings = useRunStore(s => s.warnings);
  const modelTitle = useRunStore(s => s.modelTitle);
  const setReportOpen = useRunStore(s => s.setReportOpen);
  const nodes = useModelStore(s => s.model.nodes);
  const bodyRef = useRef<HTMLDivElement>(null);
  /** 0 = Category Overview, k = Category by Replication for replication k. */
  const [view, setView] = useState(0);

  const repCount = results?.perReplication.length ?? 0;
  const replication = view > 0 && view <= repCount ? view : 0;
  const rep = replication ? results?.perReplication[replication - 1] as RepValues : undefined;

  const visibleSections = useMemo(
    () => (results ? SECTIONS.filter(s => (replication
      ? repNames(results, rep, s.category).length
      : (results.summary[s.category] ?? []).length) > 0) : []),
    [results, replication, rep],
  );

  if (status === 'running') {
    return (
      <div role="status" style={{
        position: 'fixed', bottom: 28, right: 24, background: 'white', border: '2px solid var(--chrome-border)',
        padding: '8px 16px', fontSize: 11, zIndex: 500, boxShadow: '2px 2px 8px rgba(0,0,0,0.2)',
      }}>
        Running simulation…
      </div>
    );
  }
  if (!results || !reportOpen) return null;

  const unit = results.baseTimeUnit;
  const moduleName = (id: string | null) => nodes.find(n => n.id === id)?.config.name;
  const hasHistograms = Object.keys(results.histograms.tallies).length + Object.keys(results.histograms.variables).length > 0;
  const jump = (id: string) => bodyRef.current?.querySelector(`#report-${id}`)?.scrollIntoView({ block: 'start' });

  return (
    <div className="dialog-overlay report-overlay" style={{ zIndex: 600 }}>
      <div className="dialog report-window" role="dialog" aria-label="Category Overview"
        style={{ width: 'min(980px, 96vw)', height: 'min(720px, 92vh)', display: 'flex', flexDirection: 'column' }}>
        <div className="dialog-title">
          <span>{replication ? `Category by Replication — Replication ${replication} of ${repCount}` : 'Category Overview'} — {modelTitle}</span>
          <span className="report-actions" style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
            <select aria-label="Report" value={replication} onChange={e => setView(Number(e.target.value))}
              style={{ fontSize: 10, color: '#000', maxWidth: 220 }}>
              <option value={0}>Category Overview</option>
              {results.perReplication.map((_, i) => (
                <option key={i} value={i + 1}>Category by Replication: {i + 1}</option>
              ))}
            </select>
            <button className="dialog-btn" style={REPORT_BTN}
              title={replication ? 'Every statistic of every replication' : undefined}
              onClick={() => (replication
                ? downloadCsv(`${modelTitle.replace(/\.[^.]+$/, '') || 'report'} - by replication.csv`, toReplicationCsv(results))
                : downloadCsv(`${modelTitle.replace(/\.[^.]+$/, '') || 'report'} - results.csv`, toCsv(results)))}>
              Export CSV
            </button>
            <button className="dialog-btn" style={REPORT_BTN} onClick={() => window.print()}>Print</button>
            <button className="dialog-close" aria-label="Close report" onClick={() => setReportOpen(false)}>✕</button>
          </span>
        </div>
        <div style={{ display: 'flex', flex: 1, minHeight: 0 }}>
          <nav className="report-nav" style={{ width: 170, borderRight: '1px solid var(--chrome-border)', padding: 6, fontSize: 11, overflowY: 'auto', background: 'var(--chrome-bg)' }}>
            {visibleSections.map(s => (
              <div key={s.id}><button className="report-link" onClick={() => jump(s.id)}>{s.title}</button></div>
            ))}
            {hasHistograms && replication === 0 && <div><button className="report-link" onClick={() => jump('histograms')}>Histograms</button></div>}
            {warnings.length > 0 && <div><button className="report-link" onClick={() => jump('warnings')}>Warnings ({warnings.length})</button></div>}
          </nav>
          <div ref={bodyRef} className="report-body" style={{ flex: 1, overflowY: 'auto', padding: '8px 14px', fontSize: 11, background: 'white' }}>
            <table className="report-meta">
              <tbody>
                <tr><th>Replications</th><td>{results.replications}</td><th>Base Time Units</th><td>{unit}</td></tr>
                <tr>
                  <th>Replication Length</th><td>{results.replicationLength === null ? 'Infinite' : `${fmt(results.replicationLength, 'number')} ${unit}`}</td>
                  <th>Warm-up Period</th><td>{fmt(results.warmup, 'number')} {unit}</td>
                </tr>
                <tr>
                  <th>Random Number Seed</th><td>{results.seed}</td>
                  <th>End Time</th>
                  <td>{replication ? fmt(results.endTimes[replication - 1], 'number')
                    : results.endTimes.length === 1 ? fmt(results.endTimes[0], 'number')
                      : `${fmt(Math.min(...results.endTimes), 'number')} – ${fmt(Math.max(...results.endTimes), 'number')}`} {unit}</td>
                </tr>
                {replication > 0 && <tr><th>Replication</th><td colSpan={3}>{replication} of {repCount} — values of this replication only</td></tr>}
              </tbody>
            </table>

            {replication > 0 && visibleSections.map(sec => {
              const names = repNames(results, rep, sec.category);
              return (
                <section key={sec.id} id={`report-${sec.id}`} className="report-section">
                  <h2>{sec.title}</h2>
                  {sec.groups.map(g => {
                    const stats = g.stats.filter(st => names.some(n => repValue(rep, sec.category, n, st.key) !== undefined));
                    if (!stats.length) return null;
                    return (
                      <div key={g.title}>
                        <h3>{g.title}</h3>
                        <table className="report-table" aria-label={`${sec.title} ${g.title} replication ${replication}`}>
                          <thead>
                            <tr>
                              <th style={{ textAlign: 'left' }}>Name</th>
                              {stats.map(st => <th key={st.key}>{st.label}{st.kind === 'time' ? ` (${unit})` : ''}</th>)}
                            </tr>
                          </thead>
                          <tbody>
                            {names.filter(n => stats.some(st => repValue(rep, sec.category, n, st.key) !== undefined)).map(n => (
                              <tr key={n}>
                                <td style={{ textAlign: 'left' }}>{n}</td>
                                {stats.map(st => <td key={st.key}>{fmt(repValue(rep, sec.category, n, st.key), st.kind)}</td>)}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    );
                  })}
                </section>
              );
            })}

            {replication === 0 && visibleSections.map(sec => {
              const rows = results.summary[sec.category];
              return (
                <section key={sec.id} id={`report-${sec.id}`} className="report-section">
                  <h2>{sec.title}</h2>
                  {sec.groups.map(g => {
                    const stats = g.stats.filter(st => rowsWith(rows, st.key).length > 0);
                    if (!stats.length) return null;
                    return (
                      <div key={g.title}>
                        <h3>{g.title}</h3>
                        {stats.map(st => (
                          <table key={st.key} className="report-table">
                            <thead>
                              <tr>
                                <th style={{ textAlign: 'left' }}>{st.label}{st.kind === 'time' ? ` (${unit})` : ''}</th>
                                {STAT_COLUMNS.map(c => <th key={c}>{c}</th>)}
                              </tr>
                            </thead>
                            <tbody>
                              {rowsWith(rows, st.key).map(r => (
                                <tr key={r.name}>
                                  <td style={{ textAlign: 'left' }}>{r.name}</td>
                                  {cells(r.stats[st.key], st.kind).map((c, i) => <td key={i}>{c}</td>)}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        ))}
                      </div>
                    );
                  })}
                </section>
              );
            })}

            {hasHistograms && replication === 0 && (
              <section id="report-histograms" className="report-section">
                <h2>Histograms</h2>
                <p style={{ color: '#555', margin: '2px 0 6px' }}>Pooled over all replications.</p>
                {Object.entries(results.histograms.tallies).map(([name, h]) => (
                  <Histogram key={`t-${name}`} title={`Tally: ${name} (${h.observations.toLocaleString('en-US')} observations)`} bins={h.bins} mode="count" />
                ))}
                {Object.entries(results.histograms.variables).map(([name, h]) => (
                  <Histogram key={`v-${name}`} title={`Variable: ${name} — frequency (share of time at each value)`} bins={h.bins} mode="percent" />
                ))}
              </section>
            )}

            {warnings.length > 0 && (
              <section id="report-warnings" className="report-section">
                <h2>Warnings</h2>
                <ul style={{ margin: 0, paddingLeft: 18 }}>
                  {warnings.map((w, i) => (
                    <li key={i}>{moduleName(w.moduleId) ? <b>[{moduleName(w.moduleId)}] </b> : null}{w.message}</li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

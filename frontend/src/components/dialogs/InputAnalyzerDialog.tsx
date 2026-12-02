import { useRef, useState } from 'react';
import DialogBase from './DialogBase';
import { fitData, parseValues, pText, type FitResult } from '../../inputAnalyzer/inputAnalyzer';

const MAX_FILE_BYTES = 5_000_000;

function num(v: number): string {
  return Math.abs(v) >= 1e5 || (Math.abs(v) < 1e-3 && v !== 0) ? v.toExponential(3) : String(+v.toFixed(4));
}

function FitHistogram({ result, selected }: { result: FitResult; selected: number }) {
  const W = 520, H = 200, PL = 38, PB = 22, PT = 8, PR = 8;
  const { edges, relative } = result.histogram;
  const fit = result.fits[selected];
  const lo = edges[0], hi = edges[edges.length - 1];
  const yMax = Math.max(...relative, ...(fit?.cellProbabilities ?? []), ...(fit?.curve.map(p => p[1]) ?? []), 1e-9) * 1.1;
  const X = (x: number) => PL + ((x - lo) / (hi - lo || 1)) * (W - PL - PR);
  const Y = (y: number) => H - PB - (y / yMax) * (H - PB - PT);
  const ticks = [lo, (lo + hi) / 2, hi];
  return (
    <svg width={W} height={H} role="img" aria-label="Data histogram with fitted distribution"
      style={{ background: 'white', border: '1px solid #bbb', display: 'block' }}>
      {relative.map((r, i) => (
        <rect key={i} x={X(edges[i]) + 0.5} y={Y(r)} width={Math.max(1, X(edges[i + 1]) - X(edges[i]) - 1)} height={H - PB - Y(r)}
          fill="#9ecae1" stroke="#4a78c2" strokeWidth={0.5} data-testid="ia-bar" />
      ))}
      {fit && fit.curve.length > 0 && (
        <polyline fill="none" stroke="#d62728" strokeWidth={2} data-testid="ia-curve"
          points={fit.curve.map(([x, y]) => `${X(x)},${Y(Math.min(y, yMax))}`).join(' ')} />
      )}
      {fit && fit.curve.length === 0 && fit.cellProbabilities.map((p, i) => (
        <circle key={i} cx={(X(edges[i]) + X(edges[i + 1])) / 2} cy={Y(p)} r={3} fill="#d62728" data-testid="ia-curve" />
      ))}
      <line x1={PL} y1={PT} x2={PL} y2={H - PB} stroke="#666" />
      <line x1={PL} y1={H - PB} x2={W - PR} y2={H - PB} stroke="#666" />
      <text x={PL - 3} y={PT + 8} fontSize={9} textAnchor="end">{(yMax * 100).toFixed(0)}%</text>
      <text x={PL - 3} y={H - PB} fontSize={9} textAnchor="end">0</text>
      {ticks.map((t, i) => (
        <text key={i} x={X(t)} y={H - 6} fontSize={9} textAnchor={i === 0 ? 'start' : i === 2 ? 'end' : 'middle'}>{num(t)}</text>
      ))}
    </svg>
  );
}

/** Tools > Input Analyzer: fit a distribution to data and copy its Arena expression. */
export default function InputAnalyzerDialog({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState('');
  const [intervals, setIntervals] = useState('');
  const [result, setResult] = useState<FitResult | null>(null);
  const [selected, setSelected] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const parsed = parseValues(text);

  const fitAll = async () => {
    setError(null);
    if (parsed.error) { setError(parsed.error); return; }
    const k = intervals.trim() === '' ? undefined : Number(intervals);
    if (k !== undefined && (!Number.isInteger(k) || k < 2 || k > 100)) { setError('# of Intervals must be a whole number from 2 to 100 (empty = automatic).'); return; }
    setBusy(true);
    try {
      setResult(await fitData(parsed.values, k));
      setSelected(0);
    } catch (e) {
      setResult(null);
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const openFile = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > MAX_FILE_BYTES) { setError('The file is larger than 5 MB.'); return; }
    setText(await f.text());
    setResult(null);
    setError(null);
  };

  const copy = async (expr: string) => {
    try {
      await navigator.clipboard.writeText(expr);
      setCopied(expr);
    } catch {
      setError('Copy failed. Select the expression and copy it with Ctrl+C.');
    }
  };

  const fit = result?.fits[selected];
  const s = result?.summary;

  return (
    <DialogBase title="Input Analyzer" onClose={onClose} onOk={onClose} width={760}>
      <div style={{ display: 'flex', gap: 12 }}>
        <div style={{ width: 190, flexShrink: 0 }}>
          <div style={{ fontWeight: 'bold', fontSize: 11, marginBottom: 2 }}>Data</div>
          <textarea aria-label="Data values" value={text} spellCheck={false}
            onChange={e => { setText(e.target.value); setCopied(null); }}
            placeholder={'Paste observed values\n(one per line, or separated\nby spaces or commas)'}
            style={{ width: '100%', height: 220, fontFamily: 'monospace', fontSize: 11, boxSizing: 'border-box' }} />
          <div style={{ fontSize: 10, color: parsed.error ? '#c00' : '#555', margin: '2px 0 6px' }}>
            {parsed.error ?? `${parsed.values.length.toLocaleString('en-US')} values`}
          </div>
          <div style={{ display: 'flex', gap: 4, marginBottom: 6 }}>
            <button className="dialog-btn" onClick={() => fileRef.current?.click()}>Open File...</button>
            <input ref={fileRef} type="file" accept=".txt,.dst,.csv,.dat,text/plain" style={{ display: 'none' }}
              aria-label="Data file" onChange={e => { void openFile(e.target.files?.[0]); e.target.value = ''; }} />
          </div>
          <label style={{ fontSize: 11 }}># of Intervals:{' '}
            <input className="field-input" aria-label="Number of intervals" value={intervals} placeholder="auto"
              onChange={e => setIntervals(e.target.value)} style={{ width: 50 }} />
          </label>
          <button className="dialog-btn primary" style={{ marginTop: 8, width: '100%' }}
            disabled={busy || parsed.values.length === 0} onClick={() => void fitAll()}>
            {busy ? 'Fitting...' : 'Fit All'}
          </button>
        </div>

        <div style={{ flex: 1, minWidth: 0 }}>
          {error && <div role="alert" style={{ color: '#c00', fontSize: 11, marginBottom: 6 }}>{error}</div>}
          {!result && !error && (
            <div style={{ fontSize: 11, color: '#555', padding: '20px 0' }}>
              Paste or open a data file, then press <b>Fit All</b>. The distributions are ranked by square error
              (best first); select one to see its curve and copy its expression into a module.
            </div>
          )}
          {result && s && (
            <>
              <div style={{ fontSize: 11, marginBottom: 4 }} data-testid="ia-summary">
                Number of data points: <b>{s.count}</b> · Min: {num(s.minimum)} · Max: {num(s.maximum)} ·
                Mean: {num(s.mean)} · Std Dev: {num(s.stdDev)}
              </div>
              <FitHistogram result={result} selected={selected} />
              {fit && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, margin: '6px 0' }}>
                  <span style={{ fontSize: 11 }}>Expression:</span>
                  <input className="field-input" readOnly value={fit.expression} aria-label="Fitted expression"
                    style={{ flex: 1, fontFamily: 'monospace' }} onFocus={e => e.target.select()} />
                  <button className="dialog-btn" onClick={() => void copy(fit.expression)}>
                    {copied === fit.expression ? 'Copied' : 'Copy'}
                  </button>
                </div>
              )}
              <div style={{ maxHeight: 190, overflow: 'auto', border: '1px solid #ccc' }}>
                <table style={{ width: '100%', fontSize: 11, borderCollapse: 'collapse', whiteSpace: 'nowrap' }}>
                  <thead>
                    <tr style={{ background: '#e8e8e8', position: 'sticky', top: 0 }}>
                      <th style={{ textAlign: 'left', padding: '2px 4px' }}>Distribution</th>
                      <th style={{ textAlign: 'left', padding: '2px 4px' }}>Expression</th>
                      <th style={{ textAlign: 'right', padding: '2px 4px' }}>Sq Error</th>
                      <th style={{ textAlign: 'right', padding: '2px 4px' }} title="Chi-square test p-value">Chi-Sq p</th>
                      <th style={{ textAlign: 'right', padding: '2px 4px' }} title="Kolmogorov-Smirnov test p-value">K-S p</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.fits.map((f, i) => (
                      <tr key={f.distribution} onClick={() => setSelected(i)} data-testid="ia-fit-row"
                        aria-selected={i === selected}
                        style={{ cursor: 'pointer', background: i === selected ? '#cfe3fb' : undefined }}>
                        <td style={{ padding: '1px 4px' }}>{f.distribution}{i === 0 ? ' (best)' : ''}</td>
                        <td style={{ padding: '1px 4px', fontFamily: 'monospace' }}>{f.expression}</td>
                        <td style={{ padding: '1px 4px', textAlign: 'right' }}>{f.squareError.toFixed(6)}</td>
                        <td style={{ padding: '1px 4px', textAlign: 'right' }}>{pText(f.chiSquare)}</td>
                        <td style={{ padding: '1px 4px', textAlign: 'right' }}>{pText(f.ks)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div style={{ fontSize: 10, color: '#555', marginTop: 4 }}>
                A larger p-value means the data fit the distribution better (p &lt; 0.05 usually rejects the fit).
              </div>
              {Object.entries(result.empirical).map(([kind, expr]) => (
                <div key={kind} style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4 }}>
                  <span style={{ fontSize: 11, width: 92 }}>Empirical {kind}:</span>
                  <input className="field-input" readOnly value={expr} aria-label={`Empirical ${kind}`}
                    style={{ flex: 1, fontFamily: 'monospace' }} onFocus={e => e.target.select()} />
                  <button className="dialog-btn" onClick={() => void copy(expr)}>{copied === expr ? 'Copied' : 'Copy'}</button>
                </div>
              ))}
            </>
          )}
        </div>
      </div>
    </DialogBase>
  );
}

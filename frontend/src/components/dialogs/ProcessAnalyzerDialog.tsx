import { useMemo, useRef, useState } from 'react';
import DialogBase from './DialogBase';
import { useModelStore } from '../../store/modelStore';
import { parseModelFile, ModelFileError } from '../../persistence/modelFile';
import type { ArenaModel, Scenario, ScenarioResponse, ScenarioSet } from '../../modules/types';
import {
  applyScenario, availableControls, compareMeans, controlDefault, controlKey, controlLabel, emptyScenarioSet,
  identifyBest, meanInterval, programName, responseKey, responseLabel, responseValues, responsesIn, statLabel,
} from '../../scenarios/scenarios';
import { signatureOf, useScenarioRunStore, type ScenarioRun } from '../../scenarios/scenarioRunStore';

const MAX_FILE_BYTES = 5_000_000;
const cellPad: React.CSSProperties = { padding: '2px 4px', borderBottom: '1px solid #ddd', whiteSpace: 'nowrap' };
const head: React.CSSProperties = { ...cellPad, background: '#e8e8e8', textAlign: 'left', fontWeight: 'bold', position: 'sticky', top: 0, zIndex: 1 };

function fmt(v: number, ref = v): string {
  if (!Number.isFinite(v)) return '—';
  const a = Math.abs(ref);
  if (a !== 0 && (a >= 1e6 || a < 1e-3)) return v.toExponential(3);
  return v.toFixed(a >= 100 ? 2 : 4);
}

/** Small ✕ button in a column header. */
const xBtn: React.CSSProperties = { minWidth: 0, width: 16, height: 16, padding: 0, fontSize: 9, lineHeight: '14px', marginLeft: 2 };

/** Text input that commits on blur or Enter (one undo step per edit). Render it with key={value}
 *  so it restarts from the stored value after an undo. */
function CellInput({ value, onCommit, label, placeholder, width = 70 }: {
  value: string; onCommit: (v: string) => void; label: string; placeholder?: string; width?: number;
}) {
  const [text, setText] = useState(value);
  return (
    <input className="field-input" aria-label={label} value={text} placeholder={placeholder} style={{ width }}
      onChange={e => setText(e.target.value)}
      onBlur={() => { if (text !== value) onCommit(text); }}
      onKeyDown={e => {
        // Enter commits the cell (and does not close the window, unlike Enter elsewhere in dialogs).
        if (e.key === 'Enter') { e.stopPropagation(); (e.target as HTMLInputElement).blur(); }
      }} />
  );
}

/** Confidence-interval chart (Arena PAN box and whisker): mean and 95% interval per scenario. */
function IntervalChart({ rows, best, tied }: {
  rows: { id: string; name: string; mean: number; hw: number | null }[]; best?: string; tied: string[];
}) {
  if (!rows.length) return <div style={{ fontSize: 11, color: '#555' }}>No results for this response yet.</div>;
  const W = 560, LABEL = 130, ROW = 22;
  const lo = Math.min(...rows.map(r => r.mean - (r.hw ?? 0)));
  const hi = Math.max(...rows.map(r => r.mean + (r.hw ?? 0)));
  const pad = (hi - lo) * 0.08 || Math.abs(hi) * 0.1 || 1;
  const a = lo - pad, b = hi + pad;
  const X = (v: number) => LABEL + ((v - a) / (b - a)) * (W - LABEL - 10);
  const H = rows.length * ROW + 22;
  return (
    <svg width={W} height={H} role="img" aria-label="Scenario confidence intervals" style={{ background: 'white', border: '1px solid #bbb' }}>
      {rows.map((r, i) => {
        const y = 12 + i * ROW;
        const color = r.id === best ? '#2e7d32' : tied.includes(r.id) ? '#7cb342' : '#1f5fa8';
        return (
          <g key={r.id} data-testid="pan-interval" data-best={r.id === best ? 'true' : undefined}>
            <text x={LABEL - 6} y={y + 4} fontSize={10} textAnchor="end">{r.name.length > 20 ? `${r.name.slice(0, 19)}…` : r.name}</text>
            {r.hw !== null && (
              <>
                <line x1={X(r.mean - r.hw)} x2={X(r.mean + r.hw)} y1={y} y2={y} stroke={color} strokeWidth={2} />
                <line x1={X(r.mean - r.hw)} x2={X(r.mean - r.hw)} y1={y - 5} y2={y + 5} stroke={color} strokeWidth={2} />
                <line x1={X(r.mean + r.hw)} x2={X(r.mean + r.hw)} y1={y - 5} y2={y + 5} stroke={color} strokeWidth={2} />
              </>
            )}
            <circle cx={X(r.mean)} cy={y} r={4} fill={color} />
          </g>
        );
      })}
      <line x1={LABEL} x2={W - 10} y1={H - 16} y2={H - 16} stroke="#888" />
      <text x={LABEL} y={H - 4} fontSize={9}>{fmt(a)}</text>
      <text x={W - 10} y={H - 4} fontSize={9} textAnchor="end">{fmt(b)}</text>
    </svg>
  );
}

/** Tools > Process Analyzer: run scenarios that vary controls and compare responses. */
export default function ProcessAnalyzerDialog({ onClose }: { onClose: () => void }) {
  const model = useModelStore(s => s.model);
  const stored = useModelStore(s => s.model.scenarios);
  const set: ScenarioSet = stored ?? emptyScenarioSet();
  const runs = useScenarioRunStore(s => s.runs);
  const running = useScenarioRunStore(s => s.running);
  const [selected, setSelected] = useState<string | null>(set.scenarios[0]?.id ?? null);
  const [chartKey, setChartKey] = useState<string>('');
  const [cmpA, setCmpA] = useState('');
  const [cmpB, setCmpB] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const update = (label: string, fn: (d: ScenarioSet) => void) => {
    useModelStore.getState().commit(label, d => {
      if (!d.scenarios) d.scenarios = emptyScenarioSet();
      fn(d.scenarios as ScenarioSet);
    });
  };

  // Current model of every scenario, to show stale results (changed after the run).
  const signatures = useMemo(() => {
    const out: Record<string, string> = {};
    for (const sc of set.scenarios) {
      const a = applyScenario(model, set, sc);
      out[sc.id] = a.model ? signatureOf(a.model) : '';
    }
    return out;
  }, [model, set]);

  const runOf = (id: string): ScenarioRun | undefined => runs[id];
  const isStale = (id: string) => {
    const r = runs[id];
    return !!r && r.status === 'done' && r.signature !== signatures[id];
  };
  const valuesOf = (id: string, resp: ScenarioResponse): number[] => {
    const r = runs[id];
    return r?.status === 'done' && r.perReplication && !isStale(id) ? responseValues(r.perReplication, resp) : [];
  };

  // Responses that can be added: every statistic of the runs done so far.
  const available = useMemo(() => {
    const seen = new Map<string, ScenarioResponse>();
    for (const r of Object.values(runs)) {
      if (r.status !== 'done' || !r.perReplication) continue;
      for (const resp of responsesIn(r.perReplication)) seen.set(responseKey(resp), resp);
    }
    const chosen = new Set(set.responses.map(responseKey));
    return [...seen.values()].filter(r => !chosen.has(responseKey(r)))
      .sort((x, y) => x.category.localeCompare(y.category) || x.name.localeCompare(y.name));
  }, [runs, set.responses]);

  const controls = availableControls(model).filter(c => !set.controls.some(x => controlKey(x) === controlKey(c)));

  const newId = () => `sc${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
  const addScenario = () => {
    const id = newId();
    const n = set.scenarios.length + 1;
    let name = `Scenario ${n}`;
    for (let k = n; set.scenarios.some(s => s.name === name); k++) name = `Scenario ${k + 1}`;
    update(`Add ${name}`, d => {
      d.scenarios.push({ id, name, include: true, program: '', values: {}, replications: model.runSetup.replications || 1 });
    });
    setSelected(id);
  };
  const duplicate = () => {
    const src = set.scenarios.find(s => s.id === selected);
    if (!src) return;
    const id = newId();
    update(`Duplicate ${src.name}`, d => {
      d.scenarios.splice(d.scenarios.findIndex(s => s.id === src.id) + 1, 0, { ...structuredClone(src), id, name: `${src.name} (copy)` });
    });
    setSelected(id);
  };
  const remove = () => {
    const src = set.scenarios.find(s => s.id === selected);
    if (!src) return;
    update(`Delete ${src.name}`, d => { d.scenarios = d.scenarios.filter(s => s.id !== src.id); });
    setSelected(null);
  };
  const editScenario = (id: string, label: string, fn: (s: Scenario) => void) =>
    update(label, d => { const s = d.scenarios.find(x => x.id === id); if (s) fn(s); });

  const attach = async (f: File | undefined) => {
    if (!f) return;
    setMessage(null);
    if (f.size > MAX_FILE_BYTES) { setMessage('The file is larger than 5 MB.'); return; }
    try {
      const { model: m } = parseModelFile(await f.text());
      const prog: ArenaModel = { ...m };
      delete prog.scenarios;
      const name = f.name.replace(/\.(likearena|json)$/i, '');
      const id = `pg${Date.now().toString(36)}`;
      update(`Attach program ${name}`, d => { d.programs.push({ id, name, model: prog }); });
      setMessage(`Attached program "${name}". Choose it in a scenario's Program column.`);
    } catch (e) {
      setMessage(e instanceof ModelFileError ? e.message : `Could not read ${f.name}.`);
    }
  };

  const runIds = (ids: string[]) => {
    setMessage(null);
    void useScenarioRunStore.getState().runScenarios(model, set, ids);
  };
  const included = set.scenarios.filter(s => s.include).map(s => s.id);

  // ---- chart and comparison -------------------------------------------------------
  const chartResp = set.responses.find(r => responseKey(r) === chartKey) ?? set.responses[0];
  const chartRows = chartResp ? set.scenarios.flatMap(sc => {
    const ci = meanInterval(valuesOf(sc.id, chartResp));
    return ci ? [{ id: sc.id, name: sc.name, mean: ci.mean, hw: ci.halfWidth }] : [];
  }) : [];
  const bestOf = (resp: ScenarioResponse) => resp.goal
    ? identifyBest(set.scenarios.map(sc => ({ id: sc.id, values: valuesOf(sc.id, resp) })), resp.goal)
    : null;
  const chartBest = chartResp ? bestOf(chartResp) : null;

  const scA = set.scenarios.find(s => s.id === cmpA) ?? set.scenarios[0];
  const scB = set.scenarios.find(s => s.id === cmpB) ?? set.scenarios[1];
  const cmp = chartResp && scA && scB && scA.id !== scB.id
    ? compareMeans(valuesOf(scA.id, chartResp), valuesOf(scB.id, chartResp)) : null;

  const statusText = (sc: Scenario) => {
    const r = runOf(sc.id);
    if (!r) return { text: '—', color: '#777' };
    if (r.status === 'running') return { text: 'Running…', color: '#1f5fa8' };
    if (r.status === 'error') return { text: 'Error', color: '#c00', title: r.error };
    if (r.status === 'stopped') return { text: 'Stopped', color: '#a60' };
    if (isStale(sc.id)) return { text: 'Changed — run again', color: '#a60' };
    const n = r.perReplication?.length ?? 0;
    return { text: `Done (${n} rep${n === 1 ? '' : 's'})`, color: '#2e7d32' };
  };

  return (
    <DialogBase title="Process Analyzer" onClose={onClose} onOk={onClose} width={980}>
      <div style={{ maxHeight: '74vh', overflow: 'auto', fontSize: 11 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center', marginBottom: 6 }}>
          <button className="dialog-btn" onClick={addScenario}>Add Scenario</button>
          <button className="dialog-btn" onClick={duplicate} disabled={!selected}>Duplicate</button>
          <button className="dialog-btn" onClick={remove} disabled={!selected}>Delete</button>
          <span style={{ width: 8 }} />
          <select className="field-input" aria-label="Add control" value="" disabled={!controls.length}
            onChange={e => {
              const c = controls.find(x => controlKey(x) === e.target.value);
              if (c) update(`Add control ${c.name}`, d => { d.controls.push(c); });
            }}>
            <option value="">{controls.length ? 'Add Control…' : 'No more controls'}</option>
            {controls.map(c => <option key={controlKey(c)} value={controlKey(c)}>{controlLabel(c)}</option>)}
          </select>
          <select className="field-input" aria-label="Add response" value="" disabled={!available.length} style={{ maxWidth: 260 }}
            onChange={e => {
              const r = available.find(x => responseKey(x) === e.target.value);
              if (r) update(`Add response ${responseLabel(r)}`, d => { d.responses.push(r); });
            }}>
            <option value="">{available.length ? 'Add Response…' : 'Add Response… (run a scenario first)'}</option>
            {available.map(r => <option key={responseKey(r)} value={responseKey(r)}>{r.category}: {responseLabel(r)}</option>)}
          </select>
          <button className="dialog-btn" onClick={() => fileRef.current?.click()} title="Use another saved model as a scenario's program">Attach Program…</button>
          <input ref={fileRef} type="file" accept=".likearena,.json,application/json" style={{ display: 'none' }} aria-label="Program file"
            onChange={e => { void attach(e.target.files?.[0]); e.target.value = ''; }} />
          <span style={{ flex: 1 }} />
          <button className="dialog-btn primary" disabled={running || !included.length} onClick={() => runIds(included)}>▶ Run Scenarios</button>
          <button className="dialog-btn" disabled={running || !selected} onClick={() => selected && runIds([selected])}>Run Selected</button>
          <button className="dialog-btn" disabled={!running} onClick={() => useScenarioRunStore.getState().stop()}>■ Stop</button>
        </div>
        {message && <div role="status" style={{ marginBottom: 6, color: '#333' }}>{message}</div>}

        {!set.scenarios.length ? (
          <div style={{ padding: '14px 4px', color: '#555', lineHeight: '150%' }}>
            A scenario is a run of this model (or of another saved model, its <b>program</b>) with changed <b>controls</b>:
            resource capacities, variable initial values and the number of replications. Add scenarios, run them,
            then add <b>responses</b> (report statistics) to compare them with 95% confidence intervals.
            All scenarios use the Run Setup seed, so they share random numbers and are compared replication by replication.
          </div>
        ) : (
          <div style={{ overflow: 'auto', border: '1px solid #bbb', background: 'white' }}>
            <table style={{ borderCollapse: 'collapse', width: '100%' }} aria-label="Scenarios">
              <thead>
                <tr>
                  <th style={head} title="Include in Run Scenarios">Run</th>
                  <th style={head}>Name</th>
                  <th style={head}>Program</th>
                  {set.controls.map(c => (
                    <th key={controlKey(c)} style={{ ...head, background: '#fff3c4' }}>
                      {controlLabel(c)}{' '}
                      <button className="dialog-btn" style={xBtn} aria-label={`Remove control ${c.name}`}
                        onClick={() => update(`Remove control ${c.name}`, d => { d.controls = d.controls.filter(x => controlKey(x) !== controlKey(c)); })}>✕</button>
                    </th>
                  ))}
                  <th style={{ ...head, background: '#fff3c4' }}>Replications</th>
                  <th style={head}>Status</th>
                  {set.responses.map(r => (
                    <th key={responseKey(r)} style={{ ...head, background: '#d8ecff' }} title={`${r.category}: ${r.name} · ${statLabel(r.stat)}`}>
                      {responseLabel(r)}{' '}
                      <select aria-label={`Goal for ${responseLabel(r)}`} value={r.goal ?? ''} style={{ fontSize: 9 }}
                        onChange={e => update('Set response goal', d => {
                          const x = d.responses.find(y => responseKey(y) === responseKey(r));
                          if (x) { if (e.target.value) x.goal = e.target.value as 'min' | 'max'; else delete x.goal; }
                        })}>
                        <option value="">—</option>
                        <option value="min">Min best</option>
                        <option value="max">Max best</option>
                      </select>
                      <button className="dialog-btn" style={xBtn} aria-label={`Remove response ${responseLabel(r)}`}
                        onClick={() => update('Remove response', d => { d.responses = d.responses.filter(x => responseKey(x) !== responseKey(r)); })}>✕</button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {set.scenarios.map(sc => {
                  const st = statusText(sc);
                  const programModel = sc.program ? set.programs.find(p => p.id === sc.program)?.model ?? model : model;
                  return (
                    <tr key={sc.id} data-testid="pan-row" onClick={() => setSelected(sc.id)}
                      style={{ background: sc.id === selected ? '#eaf2fc' : undefined }}>
                      <td style={cellPad}>
                        <input type="checkbox" checked={sc.include} aria-label={`Include ${sc.name}`}
                          onChange={e => editScenario(sc.id, `${e.target.checked ? 'Include' : 'Exclude'} ${sc.name}`, s => { s.include = e.target.checked; })} />
                      </td>
                      <td style={cellPad}>
                        <CellInput key={sc.name} label="Scenario name" value={sc.name} width={120}
                          onCommit={v => v.trim() && editScenario(sc.id, `Rename ${sc.name}`, s => { s.name = v.trim(); })} />
                      </td>
                      <td style={cellPad}>
                        <select className="field-input" aria-label={`Program of ${sc.name}`} value={sc.program}
                          onChange={e => editScenario(sc.id, `Program of ${sc.name}`, s => { s.program = e.target.value; })}>
                          <option value="">This model</option>
                          {set.programs.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                          {sc.program && !set.programs.some(p => p.id === sc.program) && <option value={sc.program}>(missing program)</option>}
                        </select>
                      </td>
                      {set.controls.map(c => (
                        <td key={controlKey(c)} style={{ ...cellPad, background: '#fffbea' }}>
                          <CellInput key={sc.values[controlKey(c)] ?? ''} label={`${c.name} in ${sc.name}`} value={sc.values[controlKey(c)] ?? ''}
                            placeholder={controlDefault(programModel, c)}
                            onCommit={v => editScenario(sc.id, `Set ${c.name} in ${sc.name}`, s => {
                              if (v.trim()) s.values[controlKey(c)] = v.trim(); else delete s.values[controlKey(c)];
                            })} />
                        </td>
                      ))}
                      <td style={{ ...cellPad, background: '#fffbea' }}>
                        <CellInput key={sc.replications} label={`Replications of ${sc.name}`} value={String(sc.replications)} width={50}
                          onCommit={v => {
                            const n = Number(v);
                            if (Number.isInteger(n) && n >= 1 && n <= 1000) editScenario(sc.id, `Replications of ${sc.name}`, s => { s.replications = n; });
                            else setMessage('Replications must be a whole number from 1 to 1000.');
                          }} />
                      </td>
                      <td style={{ ...cellPad, color: st.color }} title={st.title} data-testid="pan-status">{st.text}</td>
                      {set.responses.map(r => {
                        const ci = meanInterval(valuesOf(sc.id, r));
                        const best = bestOf(r);
                        const mark = best?.best === sc.id ? '#c8e6c9' : best?.tied.includes(sc.id) ? '#eef7e6' : undefined;
                        return (
                          <td key={responseKey(r)} style={{ ...cellPad, textAlign: 'right', background: mark, fontFamily: 'monospace' }}
                            data-testid="pan-response">
                            {ci ? `${fmt(ci.mean)}${ci.halfWidth !== null ? ` ± ${fmt(ci.halfWidth, ci.mean)}` : ''}` : ''}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {set.scenarios.some(sc => runs[sc.id]?.status === 'error') && (
          <div style={{ marginTop: 4 }}>
            {set.scenarios.filter(sc => runs[sc.id]?.status === 'error').map(sc => (
              <div key={sc.id} role="alert" style={{ color: '#c00' }}>{sc.name}: {runs[sc.id]?.error}</div>
            ))}
          </div>
        )}
        {set.programs.length > 0 && (
          <div style={{ marginTop: 6, color: '#333' }}>
            Programs:{' '}
            {set.programs.map(p => (
              <span key={p.id} style={{ marginRight: 10 }}>
                {p.name}{' '}
                <button className="dialog-btn" style={xBtn} aria-label={`Remove program ${p.name}`}
                  onClick={() => update(`Remove program ${p.name}`, d => {
                    d.programs = d.programs.filter(x => x.id !== p.id);
                    for (const s of d.scenarios) if (s.program === p.id) s.program = '';
                  })}>✕</button>
              </span>
            ))}
          </div>
        )}
        <div style={{ marginTop: 4, color: '#555' }}>
          Cells show the average ± 95% half width over the replications. With a goal set, the best scenario is green and
          scenarios not significantly different from it (95%) are light green.
        </div>

        {set.responses.length > 0 && (
          <div style={{ display: 'flex', gap: 14, marginTop: 10, alignItems: 'flex-start', flexWrap: 'wrap' }}>
            <div>
              <div style={{ marginBottom: 4 }}>
                <b>Chart:</b>{' '}
                <select className="field-input" aria-label="Chart response" value={chartResp ? responseKey(chartResp) : ''}
                  onChange={e => setChartKey(e.target.value)}>
                  {set.responses.map(r => <option key={responseKey(r)} value={responseKey(r)}>{responseLabel(r)}</option>)}
                </select>
              </div>
              <IntervalChart rows={chartRows} best={chartBest?.best} tied={chartBest?.tied ?? []} />
            </div>
            {set.scenarios.length >= 2 && chartResp && (
              <div style={{ minWidth: 260, maxWidth: 360 }}>
                <b>Compare two scenarios</b> ({responseLabel(chartResp)})
                <div style={{ display: 'flex', gap: 4, alignItems: 'center', margin: '4px 0' }}>
                  <select className="field-input" aria-label="Scenario A" value={scA?.id ?? ''} onChange={e => setCmpA(e.target.value)}>
                    {set.scenarios.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                  <span>−</span>
                  <select className="field-input" aria-label="Scenario B" value={scB?.id ?? ''} onChange={e => setCmpB(e.target.value)}>
                    {set.scenarios.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </div>
                <div data-testid="pan-compare" style={{ lineHeight: '150%' }}>
                  {!cmp ? 'Run both scenarios with at least 2 replications to compare them.' : (
                    <>
                      Difference of averages: <b>{fmt(cmp.diff)}</b><br />
                      95% confidence interval: [{fmt(cmp.lo)}, {fmt(cmp.hi)}]
                      {' '}({cmp.method === 'paired-t' ? 'paired-t, common random numbers' : 'Welch, different replication counts'})<br />
                      <b style={{ color: cmp.significant ? '#2e7d32' : '#a60' }}>
                        {cmp.significant
                          ? `The difference is statistically significant: ${scA!.name} is ${cmp.diff > 0 ? 'higher' : 'lower'}.`
                          : 'The interval contains 0: no significant difference.'}
                      </b>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
        <div style={{ marginTop: 8, color: '#555' }}>
          Scenarios are saved with the model (File &gt; Save); results are kept until the page is closed.
          {set.scenarios.length > 0 && ` Programs: ${[...new Set(set.scenarios.map(s => programName(set, s.program)))].join(', ')}.`}
        </div>
      </div>
    </DialogBase>
  );
}

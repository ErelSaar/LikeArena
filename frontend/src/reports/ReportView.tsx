import { useRunStore } from '../store/runStore';

export default function ReportView() {
  const run = useRunStore();

  if (run.status === 'idle') return null;

  if (run.status === 'running') {
    return (
      <div style={{
        position: 'fixed', bottom: 24, right: 24,
        background: 'white', border: '2px solid var(--chrome-border)',
        padding: '8px 16px', fontSize: 11, zIndex: 500,
        boxShadow: '2px 2px 8px rgba(0,0,0,0.2)',
      }}>
        Running simulation...
      </div>
    );
  }

  if (run.status === 'error') {
    return (
      <div style={{
        position: 'fixed', bottom: 24, right: 24,
        background: '#fff0f0', border: '2px solid #c00',
        padding: '8px 16px', fontSize: 11, zIndex: 500,
        maxWidth: 400,
      }}>
        <strong>Simulation Error:</strong><br />
        {run.error}
      </div>
    );
  }

  if (run.status === 'complete' && run.results) {
    const { summary } = run.results;
    return (
      <div style={{
        position: 'fixed', top: 60, right: 8,
        background: 'white', border: '2px solid var(--chrome-border)',
        fontSize: 11, zIndex: 500, maxWidth: 580, maxHeight: '80vh',
        overflowY: 'auto', boxShadow: '3px 3px 10px rgba(0,0,0,0.3)',
      }}>
        <div style={{
          background: 'linear-gradient(to right, #000080, #1084d0)',
          color: 'white', padding: '4px 10px', fontWeight: 'bold',
          display: 'flex', justifyContent: 'space-between',
        }}>
          <span>Simulation Results</span>
          <button
            onClick={() => run.reset()}
            style={{ background: 'none', border: 'none', color: 'white', cursor: 'pointer', fontSize: 12 }}
          >✕</button>
        </div>

        <div style={{ padding: '8px 10px' }}>
          {/* Entity Statistics */}
          {summary.entities.length > 0 && (
            <div style={{ marginBottom: 12 }}>
              <div style={{ fontWeight: 'bold', borderBottom: '1px solid #ccc', marginBottom: 4 }}>Entity Statistics</div>
              <table style={{ width: '100%', fontSize: 10, borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: '#e8e8e8' }}>
                    <th style={{ border: '1px solid #ccc', padding: '1px 4px', textAlign: 'left' }}>Entity</th>
                    <th style={{ border: '1px solid #ccc', padding: '1px 4px' }}>In</th>
                    <th style={{ border: '1px solid #ccc', padding: '1px 4px' }}>Out</th>
                    <th style={{ border: '1px solid #ccc', padding: '1px 4px' }}>Avg Time in System</th>
                    <th style={{ border: '1px solid #ccc', padding: '1px 4px' }}>WIP</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.entities.map((e, i) => (
                    <tr key={i}>
                      <td style={{ border: '1px solid #ccc', padding: '1px 4px' }}>{e.name}</td>
                      <td style={{ border: '1px solid #ccc', padding: '1px 4px', textAlign: 'right' }}>{e.numberIn}</td>
                      <td style={{ border: '1px solid #ccc', padding: '1px 4px', textAlign: 'right' }}>{e.numberOut}</td>
                      <td style={{ border: '1px solid #ccc', padding: '1px 4px', textAlign: 'right' }}>{e.avgTimeInSystem.toFixed(4)}</td>
                      <td style={{ border: '1px solid #ccc', padding: '1px 4px', textAlign: 'right' }}>{e.wip.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Resource Statistics */}
          {summary.resources.length > 0 && (
            <div style={{ marginBottom: 12 }}>
              <div style={{ fontWeight: 'bold', borderBottom: '1px solid #ccc', marginBottom: 4 }}>Resource Statistics</div>
              <table style={{ width: '100%', fontSize: 10, borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: '#e8e8e8' }}>
                    <th style={{ border: '1px solid #ccc', padding: '1px 4px', textAlign: 'left' }}>Resource</th>
                    <th style={{ border: '1px solid #ccc', padding: '1px 4px' }}>Sched. Util.</th>
                    <th style={{ border: '1px solid #ccc', padding: '1px 4px' }}>Num Busy</th>
                    <th style={{ border: '1px solid #ccc', padding: '1px 4px' }}>Num Seized</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.resources.map((r, i) => (
                    <tr key={i}>
                      <td style={{ border: '1px solid #ccc', padding: '1px 4px' }}>{r.name}</td>
                      <td style={{ border: '1px solid #ccc', padding: '1px 4px', textAlign: 'right' }}>{(r.scheduledUtilization * 100).toFixed(2)}%</td>
                      <td style={{ border: '1px solid #ccc', padding: '1px 4px', textAlign: 'right' }}>{r.numberBusy.toFixed(4)}</td>
                      <td style={{ border: '1px solid #ccc', padding: '1px 4px', textAlign: 'right' }}>{r.numberSeized}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Queue Statistics */}
          {summary.queues.length > 0 && (
            <div style={{ marginBottom: 12 }}>
              <div style={{ fontWeight: 'bold', borderBottom: '1px solid #ccc', marginBottom: 4 }}>Queue Statistics</div>
              <table style={{ width: '100%', fontSize: 10, borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: '#e8e8e8' }}>
                    <th style={{ border: '1px solid #ccc', padding: '1px 4px', textAlign: 'left' }}>Queue</th>
                    <th style={{ border: '1px solid #ccc', padding: '1px 4px' }}>Avg Number Waiting</th>
                    <th style={{ border: '1px solid #ccc', padding: '1px 4px' }}>Avg Wait Time</th>
                    <th style={{ border: '1px solid #ccc', padding: '1px 4px' }}>Max Waiting</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.queues.map((q, i) => (
                    <tr key={i}>
                      <td style={{ border: '1px solid #ccc', padding: '1px 4px' }}>{q.name}</td>
                      <td style={{ border: '1px solid #ccc', padding: '1px 4px', textAlign: 'right' }}>{q.avgNumberWaiting.toFixed(4)}</td>
                      <td style={{ border: '1px solid #ccc', padding: '1px 4px', textAlign: 'right' }}>{q.avgTimeWaiting.toFixed(4)}</td>
                      <td style={{ border: '1px solid #ccc', padding: '1px 4px', textAlign: 'right' }}>{q.maxNumberWaiting}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  return null;
}

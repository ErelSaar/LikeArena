import { useEffect } from 'react';
import { useUIStore } from '../store/uiStore';
import { useModelStore } from '../store/modelStore';

/** Arena "Errors/Warnings" window: lists problems; Find selects and shows the module. */
export default function IssuesWindow() {
  const issues = useUIStore(s => s.issues);
  const showIssues = useUIStore(s => s.showIssues);
  const focusModule = useUIStore(s => s.focusModule);
  const nodes = useModelStore(s => s.model.nodes);

  useEffect(() => {
    if (!issues) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') showIssues(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [issues, showIssues]);

  if (!issues) return null;
  const nameOf = (id: string | null) => nodes.find(n => n.id === id)?.config.name;

  return (
    <div className="dialog-overlay" style={{ zIndex: 1500 }}>
      <div className="dialog" role="dialog" aria-label="Errors/Warnings" style={{ width: 560 }}>
        <div className="dialog-title">
          <span>{issues.title}</span>
          <button className="dialog-close" aria-label="Close" onClick={() => showIssues(null)}>✕</button>
        </div>
        <div className="dialog-body" style={{ maxHeight: 360, overflowY: 'auto' }}>
          <div style={{ fontSize: 12, marginBottom: 8 }}>{issues.summary}</div>
          <table className="spreadsheet-table">
            <thead>
              <tr><th style={{ width: 60 }}>Type</th><th style={{ width: 110 }}>Module</th><th>Message</th><th style={{ width: 44 }} /></tr>
            </thead>
            <tbody>
              {issues.items.map((it, i) => {
                const name = nameOf(it.moduleId);
                return (
                  <tr key={i}>
                    <td style={{ color: it.severity === 'error' ? '#c00' : '#a60', fontWeight: 'bold' }}>
                      {it.severity === 'error' ? 'Error' : 'Warning'}
                    </td>
                    <td>{name ?? '—'}</td>
                    <td style={{ whiteSpace: 'normal' }}>{it.message}</td>
                    <td>
                      {name && (
                        <button className="dialog-btn" style={{ fontSize: 10, padding: '0 6px' }}
                          onClick={() => { showIssues(null); focusModule(it.moduleId!); }}>Find</button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="dialog-footer">
          <button className="dialog-btn primary" onClick={() => showIssues(null)}>Close</button>
        </div>
      </div>
    </div>
  );
}

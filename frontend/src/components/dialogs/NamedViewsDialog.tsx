import { useState } from 'react';
import DialogBase from './DialogBase';
import { useModelStore } from '../../store/modelStore';
import { useUIStore } from '../../store/uiStore';
import { getViewport } from '../../editor/viewportBridge';
import { showNamedView } from '../../commands';
import { levelPath } from '../../modules/submodels';

/** Arena View > Named Views: save the current view with a hot key; the key shows it again. */
export default function NamedViewsDialog({ onClose }: { onClose: () => void }) {
  const stored = useModelStore(s => s.model.views);
  const views = stored ?? [];
  const commit = useModelStore(s => s.commit);
  const model = useModelStore(s => s.model);
  const level = useModelStore(s => s.currentSubmodel);
  const levelName = (id: string | null | undefined) => {
    const path = id ? levelPath(model, id) : [];
    return path.length ? path.map(p => p.config.name).join(' › ') : 'Top-Level';
  };
  const setStatus = useUIStore(s => s.setStatusMessage);
  const [name, setName] = useState('');
  const [key, setKey] = useState('');
  const [error, setError] = useState<string | null>(null);

  const add = () => {
    const k = key.trim().toLowerCase();
    const nm = name.trim();
    const vp = getViewport();
    if (!nm) { setError('Enter a name for the view.'); return; }
    if (!/^[a-z0-9]$/.test(k)) { setError('The hot key must be one letter or digit.'); return; }
    if (views.some(v => v.key === k)) { setError(`Hot key "${k}" is already used.`); return; }
    if (!vp) { setError('The flowchart is not available.'); return; }
    commit(`Add Named View ${nm}`, d => {
      d.views = [...(d.views ?? []), { name: nm, key: k, x: vp.x, y: vp.y, zoom: vp.zoom, submodel: level }];
    });
    setName('');
    setKey('');
    setError(null);
    setStatus(`Named view "${nm}" saved — press ${k.toUpperCase()} to show it.`);
  };

  return (
    <DialogBase title="Named Views" onClose={onClose} onOk={onClose} width={420}>
      <table className="spreadsheet-table" style={{ marginBottom: 8 }}>
        <thead><tr><th>Name</th><th>Level</th><th style={{ width: 60 }}>Hot Key</th><th style={{ width: 110 }} /></tr></thead>
        <tbody>
          {views.map(v => (
            <tr key={v.key}>
              <td>{v.name}</td>
              <td>{levelName(v.submodel)}</td>
              <td style={{ textAlign: 'center' }}>{v.key.toUpperCase()}</td>
              <td>
                <button className="dialog-btn" style={{ fontSize: 10, padding: '0 6px' }} onClick={() => showNamedView(v)}>Show</button>{' '}
                <button className="dialog-btn" style={{ fontSize: 10, padding: '0 6px' }}
                  onClick={() => commit(`Delete Named View ${v.name}`, d => { d.views = (d.views ?? []).filter(x => x.key !== v.key); })}>
                  Delete
                </button>
              </td>
            </tr>
          ))}
          {!views.length && <tr><td colSpan={4} style={{ color: '#888', fontStyle: 'italic' }}>No named views yet.</td></tr>}
        </tbody>
      </table>
      <div style={{ fontWeight: 'bold', fontSize: 11, marginBottom: 4 }}>Add the current view</div>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <input className="field-input" aria-label="View name" placeholder="Name, e.g. Haifa" value={name}
          onChange={e => setName(e.target.value)} style={{ width: 170 }} />
        <input className="field-input" aria-label="Hot key" placeholder="Key" maxLength={1} value={key}
          onChange={e => setKey(e.target.value)} style={{ width: 40, textAlign: 'center' }} />
        <button className="dialog-btn" onClick={add}>Add</button>
      </div>
      {error && <div style={{ color: '#c00', fontSize: 11, marginTop: 6 }}>{error}</div>}
    </DialogBase>
  );
}

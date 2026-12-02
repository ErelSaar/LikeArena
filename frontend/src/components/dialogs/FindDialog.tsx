import { useMemo, useState } from 'react';
import DialogBase from './DialogBase';
import { useModelStore } from '../../store/modelStore';
import { useUIStore } from '../../store/uiStore';

/** Edit > Find: search modules and animation objects by name and show the one picked. */
export default function FindDialog({ onClose }: { onClose: () => void }) {
  const nodes = useModelStore(s => s.model.nodes);
  const focusModule = useUIStore(s => s.focusModule);
  const [text, setText] = useState('');
  const matches = useMemo(() => {
    const q = text.trim().toLowerCase();
    return q ? nodes.filter(n => n.config.name.toLowerCase().includes(q) || n.type.toLowerCase().includes(q)) : nodes;
  }, [nodes, text]);
  const go = (id: string) => { onClose(); focusModule(id); };

  return (
    <DialogBase title="Find" onClose={onClose} onOk={() => { if (matches[0]) go(matches[0].id); }} width={380}>
      <input className="field-input" autoFocus aria-label="Find text" placeholder="Module name or type"
        value={text} onChange={e => setText(e.target.value)} style={{ width: '100%', marginBottom: 6 }} />
      <div style={{ maxHeight: 220, overflowY: 'auto', border: '1px solid #ccc', background: 'white' }}>
        {matches.map(n => (
          <div key={n.id} role="button" className="find-result" onClick={() => go(n.id)}
            style={{ padding: '2px 6px', cursor: 'pointer', fontSize: 11, display: 'flex', justifyContent: 'space-between' }}>
            <span>{n.config.name}</span><span style={{ color: '#777' }}>{n.type}</span>
          </div>
        ))}
        {!matches.length && <div style={{ padding: 6, color: '#888', fontSize: 11 }}>Nothing found.</div>}
      </div>
    </DialogBase>
  );
}

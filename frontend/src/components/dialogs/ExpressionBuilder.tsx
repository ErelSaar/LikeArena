import { useRef, useState } from 'react';
import DialogBase from './DialogBase';
import { builderCategories, insertAt, useExpressionCheck } from '../../expressions/expressionCheck';

// Arena Expression Builder: a tree of expression types (distributions, math,
// logic, TNOW, entity values, attributes, variables, NQ / NR / MR / NC with the
// model's names). Clicking an item inserts it at the cursor of the Current
// Expression, which is checked while it is edited.

export default function ExpressionBuilder({ title, initial, onOk, onClose }: {
  title: string;
  initial: string;
  onOk: (text: string) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState(initial);
  const [categoryId, setCategoryId] = useState('distributions');
  const inputRef = useRef<HTMLInputElement>(null);
  const check = useExpressionCheck(text, { withNames: true });
  const categories = builderCategories(check.status === 'unavailable' ? undefined : check.names ?? {
    variables: [], attributes: [], queues: [], resources: [], counters: [], stations: [], sequences: [],
  });
  const loading = !check.names && check.status !== 'unavailable';
  const category = categories.find(c => c.id === categoryId) ?? categories[0];

  const insert = (item: string) => {
    const el = inputRef.current;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    const next = insertAt(text, start, end, item);
    setText(next.text);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(next.cursor, next.cursor);
    });
  };

  return (
    <DialogBase title={`Expression Builder — ${title}`} onClose={onClose} onOk={() => onOk(text.trim())} width={640} helpTopic="expressions">
      <div style={{ display: 'flex', gap: 8, height: 250 }}>
        <div role="listbox" aria-label="Expression type"
          style={{ width: 190, border: '1px solid #999', background: 'white', overflowY: 'auto', fontSize: 11 }}>
          {categories.map(c => (
            <div key={c.id} role="option" aria-selected={c.id === category.id} tabIndex={0}
              onClick={() => setCategoryId(c.id)}
              onKeyDown={e => { if (e.key === ' ') { e.preventDefault(); setCategoryId(c.id); } }}
              style={{ padding: '2px 6px', cursor: 'pointer', background: c.id === category.id ? '#000080' : undefined,
                color: c.id === category.id ? 'white' : undefined }}>
              {c.title}{c.count ? ` (${c.count})` : ''}
            </div>
          ))}
        </div>
        <div aria-label={`${category.title} items`} role="group"
          style={{ flex: 1, border: '1px solid #999', background: 'white', overflowY: 'auto', fontSize: 11, padding: 2 }}>
          {category.items.length === 0 && (
            <div style={{ color: '#666', padding: 6 }}>{loading ? 'Loading the model names…' : category.empty}</div>
          )}
          {category.items.map(it => (
            <button key={it.label} type="button" className="expression-item" onClick={() => insert(it.insert)}
              title={`Insert ${it.insert.replace('|', '')}`}
              style={{ display: 'flex', width: '100%', justifyContent: 'space-between', gap: 8, border: 'none',
                background: 'none', textAlign: 'left', padding: '2px 4px', cursor: 'pointer', fontSize: 11 }}>
              <span style={{ fontFamily: 'monospace' }}>{it.label}</span>
              {it.help && <span style={{ color: '#666' }}>{it.help}</span>}
            </button>
          ))}
        </div>
      </div>
      <div style={{ marginTop: 8, fontSize: 11 }}>
        <label htmlFor="expression-builder-text" style={{ fontWeight: 'bold' }}>Current Expression:</label>
        <div style={{ display: 'flex', gap: 4, marginTop: 2 }}>
          <input id="expression-builder-text" ref={inputRef} className="field-input" value={text} autoFocus
            onChange={e => setText(e.target.value)} style={{ flex: 1, fontFamily: 'monospace' }} />
          <button type="button" className="dialog-btn" style={{ minWidth: 0 }} onClick={() => { setText(''); inputRef.current?.focus(); }}>Clear</button>
        </div>
        <div role="status" aria-label="Expression check" style={{ minHeight: 14, marginTop: 3,
          color: check.status === 'error' ? '#c00' : check.status === 'ok' ? '#2e7d32' : '#666' }}>
          {check.status === 'error' ? check.error
            : check.status === 'ok' ? '✓ Valid expression'
              : check.status === 'unavailable' ? 'The expression cannot be checked: the simulation server is not reachable.' : ''}
        </div>
      </div>
    </DialogBase>
  );
}

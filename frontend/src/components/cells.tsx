import { useRef, useState } from 'react';

/** Spreadsheet text cell: click to edit; Enter / blur commits, Escape cancels. */
export function TextCell({ value, onCommit, testId }: {
  value: string;
  onCommit: (text: string) => void;
  testId?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const cancelled = useRef(false);

  const start = () => { setDraft(value); cancelled.current = false; setEditing(true); };

  if (!editing) {
    return (
      <td onClick={start} style={{ cursor: 'text' }} data-testid={testId}>{value}</td>
    );
  }
  return (
    <td>
      <input
        autoFocus
        data-testid={testId ? `${testId}-input` : undefined}
        value={draft}
        onFocus={e => e.currentTarget.select()}
        onChange={e => setDraft(e.target.value)}
        onBlur={() => {
          setEditing(false);
          if (!cancelled.current && draft !== value) onCommit(draft);
        }}
        onKeyDown={e => {
          if (e.key === 'Enter') { e.currentTarget.blur(); }
          if (e.key === 'Escape') { cancelled.current = true; e.stopPropagation(); e.currentTarget.blur(); }
        }}
        style={{ width: '100%', border: 'none', outline: '1px solid #0078d4', fontSize: 11, padding: '0 2px', background: 'white' }}
      />
    </td>
  );
}

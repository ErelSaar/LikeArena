import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useExpressionCheck } from '../expressions/expressionCheck';
import ExpressionBuilder from './dialogs/ExpressionBuilder';

// An expression field: checked while typing (red message under the field, or
// a green tick), and right-click or the "…" button opens the Expression Builder
// (as in Arena).

export default function ExpressionInput({ value, onChange, label, width = 160, compact = false, placeholder, check = true }: {
  value: string;
  onChange: (v: string) => void;
  /** Accessible name of the field (also the Expression Builder's title). */
  label: string;
  width?: number | string;
  /** Inside a table cell: no border, full width. */
  compact?: boolean;
  placeholder?: string;
  /** false for fields that are not expressions at the moment (e.g. a picture name). */
  check?: boolean;
}) {
  const [building, setBuilding] = useState(false);
  const result = useExpressionCheck(value, { enabled: check });
  const bad = result.status === 'error';

  return (
    <span className="expression-input" style={{ display: 'inline-flex', flexDirection: 'column', width: compact ? '100%' : undefined }}>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
        <input
          className={compact ? undefined : 'field-input'}
          aria-label={label}
          aria-invalid={bad || undefined}
          value={value}
          placeholder={placeholder}
          title={check ? 'Right-click to build an expression' : undefined}
          style={compact
            ? { width: '100%', border: bad ? '1px solid #d00' : 'none', fontSize: 11, padding: '1px 2px' }
            : { width, ...(bad ? { borderColor: '#d00', outline: '1px solid #d00' } : {}) }}
          onChange={e => onChange(e.target.value)}
          onContextMenu={check ? e => { e.preventDefault(); setBuilding(true); } : undefined}
        />
        {check && (
          <button type="button" className="expression-build-btn" aria-label="Build"
            title={`Expression Builder: ${label}`} onClick={() => setBuilding(true)}
            style={{ fontSize: 10, padding: '0 3px', lineHeight: '14px', cursor: 'pointer', border: '1px solid #999', background: '#f0f0f0' }}>
            …
          </button>
        )}
        {!compact && result.status === 'ok' && (
          <span data-testid="expression-ok" title="Valid expression" style={{ color: '#2e9d3a', fontSize: 12 }}>✓</span>
        )}
      </span>
      {bad && (
        <span role="alert" className="expression-error"
          style={{ color: '#c00', fontSize: 10, maxWidth: compact ? undefined : 260, lineHeight: '12px', marginTop: 1, whiteSpace: 'normal' }}>
          {result.error}
        </span>
      )}
      {building && createPortal(
        <ExpressionBuilder
          title={label}
          initial={value}
          onOk={v => { onChange(v); setBuilding(false); }}
          onClose={() => setBuilding(false)}
        />,
        document.body,
      )}
    </span>
  );
}

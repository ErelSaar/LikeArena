import { useEffect, useRef, useState } from 'react';
import type { ModuleConfig } from '../../modules/types';
import { DraftConfigContext } from '../../expressions/expressionCheck';
import ExpressionInput from '../ExpressionInput';
import { useUIStore } from '../../store/uiStore';
import { helpTopicForDialog } from '../../help/helpTopics';

/** Open dialogs, innermost last: only the innermost one answers Enter and Escape. */
const openDialogs: object[] = [];

interface DialogBaseProps {
  title: string;
  onClose: () => void;
  onOk: () => void;
  onHelp?: () => void;
  children: React.ReactNode;
  width?: number;
  /** The module config being edited: expression fields check their names against it. */
  draft?: ModuleConfig;
  /** Help topic of the Help button (F1); by default the open dialog's module; null = no Help button. */
  helpTopic?: string | null;
  /** Only a Close button (OK = Close). */
  closeOnly?: boolean;
}

export default function DialogBase({ title, onClose, onOk, onHelp, children, width = 460, draft, helpTopic, closeOnly = false }: DialogBaseProps) {
  const openDialogType = useUIStore(s => s.openDialog);
  const openHelp = useUIStore(s => s.openHelp);
  const topic = helpTopic === undefined ? helpTopicForDialog(openDialogType) : helpTopic;
  const help = onHelp ?? (topic ? () => openHelp(topic) : undefined);
  const overlayRef = useRef<HTMLDivElement>(null);
  const [me] = useState(() => ({}));

  useEffect(() => {
    openDialogs.push(me);
    return () => { openDialogs.splice(openDialogs.indexOf(me), 1); };
  }, [me]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (openDialogs[openDialogs.length - 1] !== me) return;
      if (e.key === 'Escape') onClose();
      // Enter = OK, except where Enter has its own meaning (new line in a
      // textarea, opening a dropdown, pressing a focused button).
      if (e.key === 'Enter' && !e.isComposing) {
        const t = e.target as HTMLElement | null;
        const tag = t?.tagName;
        if (tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return;
        e.preventDefault();
        onOk();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose, onOk, me]);

  const dialog = (
    <div className="dialog-overlay" ref={overlayRef}>
      <div className="dialog" role="dialog" aria-label={title} style={{ width }}>
        <div className="dialog-title">
          <span>{title}</span>
          <button className="dialog-close" onClick={onClose}>✕</button>
        </div>
        <div className="dialog-body">
          {children}
        </div>
        <div className="dialog-footer">
          {closeOnly
            ? <button className="dialog-btn primary" onClick={onClose}>Close</button>
            : <>
              <button className="dialog-btn primary" onClick={onOk}>OK</button>
              <button className="dialog-btn" onClick={onClose}>Cancel</button>
            </>}
          {help && <button className="dialog-btn" onClick={help}>Help</button>}
        </div>
      </div>
    </div>
  );
  return draft ? <DraftConfigContext.Provider value={draft}>{dialog}</DraftConfigContext.Provider> : dialog;
}

// Shared form primitives
export function FieldRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="field-row">
      <label className="field-label">{label}:</label>
      {children}
    </div>
  );
}

export function FieldInput({ value, onChange, width = 160 }: {
  value: string | number;
  onChange: (v: string) => void;
  width?: number;
}) {
  // While the field has focus it shows exactly what was typed, so numeric
  // fields that store Number(text) still accept "0.", "-" or an empty value
  // during typing; on blur it shows the stored value again.
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      className="field-input"
      style={{ width }}
      value={draft ?? String(value ?? '')}
      onFocus={() => setDraft(String(value ?? ''))}
      onBlur={() => setDraft(null)}
      onChange={e => { setDraft(e.target.value); onChange(e.target.value); }}
    />
  );
}

export function FieldSelect({ value, onChange, options, width = 164 }: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label?: string }[];
  width?: number;
}) {
  return (
    <select
      className="field-select"
      style={{ width }}
      value={value}
      onChange={e => onChange(e.target.value)}
    >
      {options.map(o => (
        <option key={o.value} value={o.value}>{o.label ?? o.value}</option>
      ))}
    </select>
  );
}

export function SectionHeader({ title }: { title: string }) {
  return (
    <div style={{
      marginTop: 8, marginBottom: 4,
      borderBottom: '1px solid var(--chrome-border)',
      fontWeight: 'bold', fontSize: 11,
      paddingBottom: 2,
    }}>
      {title}
    </div>
  );
}

export function DistributionEditor({
  dist, onChange, includeSchedule = false
}: {
  dist: import('../../modules/types').Distribution;
  onChange: (d: import('../../modules/types').Distribution) => void;
  includeSchedule?: boolean;
}) {
  const typeOptions = [
    { value: 'Constant' },
    { value: 'EXPO', label: 'EXPO (Exponential)' },
    { value: 'NORM', label: 'NORM (Normal)' },
    { value: 'TRIA', label: 'TRIA (Triangular)' },
    { value: 'UNIF', label: 'UNIF (Uniform)' },
    { value: 'WEIB', label: 'WEIB (Weibull)' },
    { value: 'ERLA', label: 'ERLA (Erlang)' },
    { value: 'LOGN', label: 'LOGN (Lognormal)' },
    { value: 'BETA', label: 'BETA (Beta)' },
    { value: 'GAMM', label: 'GAMM (Gamma)' },
    { value: 'Expression' },
    ...(includeSchedule ? [{ value: 'Schedule' }] : []),
  ];

  const timeUnitOptions = [
    { value: 'Seconds' }, { value: 'Minutes' }, { value: 'Hours' }, { value: 'Days' }
  ];

  return (
    <div>
      <FieldRow label="Type">
        <FieldSelect
          value={dist.type}
          onChange={v => onChange({ ...dist, type: v as typeof dist.type })}
          options={typeOptions}
        />
      </FieldRow>

      {dist.type === 'Constant' && (
        <FieldRow label="Value">
          <FieldInput value={dist.value ?? 0} onChange={v => onChange({ ...dist, value: Number(v) })} width={80} />
        </FieldRow>
      )}

      {dist.type === 'EXPO' && (
        <FieldRow label="Mean">
          <FieldInput value={dist.mean ?? 0} onChange={v => onChange({ ...dist, mean: Number(v) })} width={80} />
        </FieldRow>
      )}

      {dist.type === 'NORM' && (<>
        <FieldRow label="Mean">
          <FieldInput value={dist.mean ?? 0} onChange={v => onChange({ ...dist, mean: Number(v) })} width={80} />
        </FieldRow>
        <FieldRow label="Std Dev">
          <FieldInput value={dist.stdDev ?? 1} onChange={v => onChange({ ...dist, stdDev: Number(v) })} width={80} />
        </FieldRow>
      </>)}

      {dist.type === 'TRIA' && (<>
        <FieldRow label="Min">
          <FieldInput value={dist.min ?? 0} onChange={v => onChange({ ...dist, min: Number(v) })} width={80} />
        </FieldRow>
        <FieldRow label="Mode">
          <FieldInput value={dist.mode ?? 5} onChange={v => onChange({ ...dist, mode: Number(v) })} width={80} />
        </FieldRow>
        <FieldRow label="Max">
          <FieldInput value={dist.max ?? 10} onChange={v => onChange({ ...dist, max: Number(v) })} width={80} />
        </FieldRow>
      </>)}

      {dist.type === 'UNIF' && (<>
        <FieldRow label="Min">
          <FieldInput value={dist.min ?? 0} onChange={v => onChange({ ...dist, min: Number(v) })} width={80} />
        </FieldRow>
        <FieldRow label="Max">
          <FieldInput value={dist.max ?? 10} onChange={v => onChange({ ...dist, max: Number(v) })} width={80} />
        </FieldRow>
      </>)}

      {dist.type === 'WEIB' && (<>
        <FieldRow label="Scale">
          <FieldInput value={dist.scale ?? 1} onChange={v => onChange({ ...dist, scale: Number(v) })} width={80} />
        </FieldRow>
        <FieldRow label="Shape">
          <FieldInput value={dist.shape ?? 1} onChange={v => onChange({ ...dist, shape: Number(v) })} width={80} />
        </FieldRow>
      </>)}

      {dist.type === 'ERLA' && (<>
        <FieldRow label="Exp Mean">
          <FieldInput value={dist.expMean ?? 1} onChange={v => onChange({ ...dist, expMean: Number(v) })} width={80} />
        </FieldRow>
        <FieldRow label="k Value">
          <FieldInput value={dist.kValue ?? 1} onChange={v => onChange({ ...dist, kValue: Math.max(1, Math.round(Number(v))) })} width={80} />
        </FieldRow>
      </>)}

      {dist.type === 'LOGN' && (<>
        <FieldRow label="Log Mean">
          <FieldInput value={dist.logMean ?? 0} onChange={v => onChange({ ...dist, logMean: Number(v) })} width={80} />
        </FieldRow>
        <FieldRow label="Log Std Dev">
          <FieldInput value={dist.logStdDev ?? 1} onChange={v => onChange({ ...dist, logStdDev: Number(v) })} width={80} />
        </FieldRow>
      </>)}

      {dist.type === 'BETA' && (<>
        <FieldRow label="Alpha">
          <FieldInput value={dist.alpha ?? 1} onChange={v => onChange({ ...dist, alpha: Number(v) })} width={80} />
        </FieldRow>
        <FieldRow label="Beta">
          <FieldInput value={dist.beta ?? 1} onChange={v => onChange({ ...dist, beta: Number(v) })} width={80} />
        </FieldRow>
      </>)}

      {dist.type === 'GAMM' && (<>
        <FieldRow label="Scale">
          <FieldInput value={dist.scale ?? 1} onChange={v => onChange({ ...dist, scale: Number(v) })} width={80} />
        </FieldRow>
        <FieldRow label="Shape">
          <FieldInput value={dist.shape ?? 1} onChange={v => onChange({ ...dist, shape: Number(v) })} width={80} />
        </FieldRow>
      </>)}

      {dist.type === 'Expression' && (
        <FieldRow label="Expression">
          <ExpressionInput label="Expression" value={dist.expression ?? ''} onChange={v => onChange({ ...dist, expression: v })} width={160} />
        </FieldRow>
      )}

      {dist.type === 'Schedule' && (
        <FieldRow label="Schedule Name">
          <FieldInput value={dist.scheduleName ?? ''} onChange={v => onChange({ ...dist, scheduleName: v })} width={160} />
        </FieldRow>
      )}

      <FieldRow label="Units">
        <FieldSelect
          value={dist.units ?? 'Minutes'}
          onChange={v => onChange({ ...dist, units: v as typeof dist.units })}
          options={timeUnitOptions}
          width={100}
        />
      </FieldRow>
    </div>
  );
}

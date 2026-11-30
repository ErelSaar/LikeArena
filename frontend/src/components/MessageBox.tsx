import { useEffect, useRef } from 'react';
import { useUIStore } from '../store/uiStore';

const ICONS: Record<string, { glyph: string; color: string }> = {
  question: { glyph: '?', color: '#1a5fb4' },
  warning: { glyph: '!', color: '#c88a00' },
  error: { glyph: '✕', color: '#c00000' },
  info: { glyph: 'i', color: '#1a5fb4' },
};

/** Arena-style modal message box driven by uiStore.showMessageBox(). */
export default function MessageBox() {
  const box = useUIStore(s => s.messageBox);
  const close = useUIStore(s => s.closeMessageBox);
  const firstBtn = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!box) return;
    firstBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(box.buttons[box.buttons.length - 1]); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [box, close]);

  if (!box) return null;
  const icon = ICONS[box.icon ?? 'info'];

  return (
    <div className="dialog-overlay" style={{ zIndex: 2000 }}>
      <div className="dialog" role="alertdialog" aria-label={box.title} style={{ width: 380 }}>
        <div className="dialog-title"><span>{box.title}</span></div>
        <div className="dialog-body" style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
          <div style={{
            width: 28, height: 28, borderRadius: '50%', flexShrink: 0,
            background: icon.color, color: 'white', fontWeight: 'bold', fontSize: 16,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>{icon.glyph}</div>
          <div style={{ fontSize: 12, whiteSpace: 'pre-wrap', lineHeight: 1.4, paddingTop: 4 }}>{box.message}</div>
        </div>
        <div className="dialog-footer">
          {box.buttons.map((b, i) => (
            <button
              key={b}
              ref={i === 0 ? firstBtn : undefined}
              className={`dialog-btn ${i === 0 ? 'primary' : ''}`}
              onClick={() => close(b)}
            >{b}</button>
          ))}
        </div>
      </div>
    </div>
  );
}

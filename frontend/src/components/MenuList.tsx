export interface MenuItem {
  label?: string;
  shortcut?: string;
  action?: () => void;
  separator?: boolean;
  disabled?: boolean;
  checked?: boolean;
}

export default function MenuList({ items, onClose, style, className = 'dropdown-menu' }: {
  items: MenuItem[];
  onClose: () => void;
  style?: React.CSSProperties;
  className?: string;
}) {
  return (
    <div className={className} style={style} role="menu" onMouseDown={e => e.stopPropagation()}>
      {items.map((item, i) => {
        if (item.separator) return <div key={i} className="dropdown-separator" />;
        return (
          <div
            key={i}
            role="menuitem"
            aria-disabled={item.disabled || undefined}
            className={`dropdown-item ${item.disabled ? 'disabled' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              if (item.disabled || !item.action) return;
              onClose();
              item.action();
            }}
          >
            <span>
              <span style={{ display: 'inline-block', width: 14, marginLeft: -16 }}>{item.checked ? '✓' : ''}</span>
              {item.label}
            </span>
            {item.shortcut && <span className="dropdown-shortcut">{item.shortcut}</span>}
          </div>
        );
      })}
    </div>
  );
}

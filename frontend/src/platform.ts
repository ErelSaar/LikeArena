// Platform helpers for keyboard shortcut labels.

export const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/** Shortcut label using the platform's modifier, e.g. "⌘Z" on macOS, "Ctrl+Z" elsewhere. */
export function shortcut(keys: string, opts: { shift?: boolean } = {}): string {
  if (IS_MAC) return `${opts.shift ? '⇧' : ''}⌘${keys}`;
  return `Ctrl+${opts.shift ? 'Shift+' : ''}${keys}`;
}

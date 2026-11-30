// Unique-name helpers. Arena requires module and data-module names to be unique;
// the engine also keys queues ("<Process>.Queue") and statistics by name.

/** Smallest `${base} ${n}` (n >= 1) that is not in `taken`. */
export function nextNumberedName(base: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  let n = 1;
  while (used.has(`${base} ${n}`)) n++;
  return `${base} ${n}`;
}

/**
 * Name for a copy of `name`: keeps the name if it is free, otherwise strips a
 * trailing number ("Process 3" -> "Process") and picks the next free number.
 */
export function uniqueCopyName(name: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  if (!used.has(name)) return name;
  const base = name.replace(/\s+\d+$/, '').trim() || name;
  return nextNumberedName(base, used);
}

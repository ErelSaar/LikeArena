import type { ArenaModel, ArenaNode, DecideConfig, ModuleType } from './types';

// Exit points of each module (must match backend/app/engine/model.py).
// Arena rules: every exit point has at most one connection, Create has no
// entry point, Dispose has no exit point.

export interface ExitDef {
  id: string;
  label: string;
}

export function decideExits(cfg: DecideConfig): ExitDef[] {
  if (!cfg.type || cfg.type.startsWith('2-Way')) {
    return [{ id: 'true', label: 'True' }, { id: 'false', label: 'False' }];
  }
  const outs = cfg.outputs ?? [];
  return [
    ...outs.map((o, i) => ({ id: `cond${i}`, label: o.label || `${i + 1}` })),
    { id: 'else', label: 'Else' },
  ];
}

export const ANNOTATION_TYPES = new Set<ModuleType>(['Clock', 'Date', 'Variable', 'Level', 'Plot', 'Histogram',
  'AnimQueue', 'AnimResource', 'Line', 'Box', 'Ellipse', 'Text']);
export const DRAW_TYPES = new Set<ModuleType>(['Line', 'Box', 'Ellipse', 'Text']);
export const isAnnotation = (type: ModuleType) => ANNOTATION_TYPES.has(type);

export function exitsOf(node: Pick<ArenaNode, 'type' | 'config'>): ExitDef[] {
  if (isAnnotation(node.type) || node.type === 'Submodel') return [];
  switch (node.type) {
    case 'Dispose': return [];
    // Route / Transport / Convey send the entity to a Station module, not along a connection.
    case 'Route': case 'Transport': case 'Convey': return [];
    case 'Decide': return decideExits(node.config as DecideConfig);
    case 'Separate': return [{ id: 'original', label: 'Original' }, { id: 'duplicate', label: 'Duplicate' }];
    case 'Match': return Array.from({ length: matchCount(node.config) }, (_, i) => ({ id: `out${i + 1}`, label: `${i + 1}` }));
    default: return [{ id: 'out', label: 'Exit' }];
  }
}

export function matchCount(config: unknown): number {
  const n = Number((config as { numberToMatch?: unknown }).numberToMatch ?? 2);
  return Math.min(5, Math.max(2, Number.isFinite(n) ? Math.round(n) : 2));
}

/** Entry points: Match has one per matched queue; Create has none. */
export function entriesOf(node: Pick<ArenaNode, 'type' | 'config'>): ExitDef[] {
  if (node.type === 'Create' || node.type === 'Submodel' || isAnnotation(node.type)) return [];
  if (node.type === 'Match') return Array.from({ length: matchCount(node.config) }, (_, i) => ({ id: `in${i + 1}`, label: `${i + 1}` }));
  return [{ id: 'in', label: 'Entry' }];
}

export function hasEntry(type: ModuleType): boolean {
  return type !== 'Create' && type !== 'Submodel' && !isAnnotation(type);
}

/** Canvas size of a module, used for Arrange (align / distribute). */
export function nodeSize(node: Pick<ArenaNode, 'type' | 'config'>): { width: number; height: number } {
  if (isAnnotation(node.type)) {
    const c = node.config as { width?: number; height?: number };
    return { width: c.width ?? 100, height: c.height ?? 40 };
  }
  if (node.type === 'Submodel') return { width: 120, height: 70 };
  if (node.type === 'Match') return { width: 100, height: Math.max(60, 16 * matchCount(node.config) + 12) };
  if (node.type === 'Decide') {
    const n = exitsOf(node).length;
    return { width: 110, height: n > 2 ? Math.max(70, 22 * n) : 70 };
  }
  return { width: 100, height: 60 };
}

/** Why a connection is not allowed, or null when it is. */
export function connectionProblem(
  model: ArenaModel,
  c: { source: string; target: string; sourceHandle?: string | null; targetHandle?: string | null },
): string | null {
  const src = model.nodes.find(n => n.id === c.source);
  const tgt = model.nodes.find(n => n.id === c.target);
  if (!src || !tgt) return 'Unknown module.';
  if (src.id === tgt.id) return 'A module cannot be connected to itself.';
  if (!hasEntry(tgt.type)) return 'A Create module has no entry point.';
  if (c.targetHandle != null && !entriesOf(tgt).some(e => e.id === c.targetHandle)) return `${tgt.config.name} has no such entry point.`;
  const handle = c.sourceHandle ?? 'out';
  if (!exitsOf(src).some(e => e.id === handle)) return `${src.config.name} has no such exit point.`;
  if (model.edges.some(e => e.source === src.id && (e.sourceHandle ?? 'out') === handle)) {
    return `This exit point of ${src.config.name} is already connected. Delete that connection first.`;
  }
  return null;
}

/** First exit point of a module that has no connection yet (for Auto-Connect). */
export function firstFreeExit(model: ArenaModel, node: ArenaNode): string | null {
  const used = new Set(model.edges.filter(e => e.source === node.id).map(e => e.sourceHandle ?? 'out'));
  return exitsOf(node).find(e => !used.has(e.id))?.id ?? null;
}

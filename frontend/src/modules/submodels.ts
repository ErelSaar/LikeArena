import type { ArenaModel, ArenaNode } from './types';
import { nodeSize } from './exits';

// Arena Submodels: a Submodel groups modules (and other submodels) under one
// shape on its parent level; double-clicking it shows its contents. A module
// belongs to the Submodel named by its `submodel` field (none = Top-Level).
//
// Submodels only change what the canvas shows: connections stay between the
// real modules, so the simulation sees one flat model. On a level, a
// connection to a module inside a submodel is drawn to the submodel's shape,
// and one that leaves the level is drawn to a "To ..." / "From ..." marker.

export type Level = string | null;

export const levelOf = (n: Pick<ArenaNode, 'submodel'>): Level => n.submodel ?? null;

export const isSubmodel = (n: Pick<ArenaNode, 'type'> | undefined): boolean => n?.type === 'Submodel';

function byIdMap(model: ArenaModel): Map<string, ArenaNode> {
  return new Map(model.nodes.map(n => [n.id, n]));
}

/** The Submodels from the Top-Level down to `level` (empty for the Top-Level). */
export function levelPath(model: ArenaModel, level: Level): ArenaNode[] {
  const byId = byIdMap(model);
  const path: ArenaNode[] = [];
  let cur = level ? byId.get(level) : undefined;
  while (cur && path.length < 100) {
    path.unshift(cur);
    cur = cur.submodel ? byId.get(cur.submodel) : undefined;
  }
  return path;
}

/** Ids of every node inside a Submodel, at any depth. */
export function descendants(model: ArenaModel, submodelId: string): Set<string> {
  const out = new Set<string>();
  let frontier = [submodelId];
  while (frontier.length) {
    const next: string[] = [];
    for (const n of model.nodes) {
      if (n.submodel && frontier.includes(n.submodel) && !out.has(n.id)) {
        out.add(n.id);
        if (isSubmodel(n)) next.push(n.id);
      }
    }
    frontier = next;
  }
  return out;
}

/** Ids plus everything inside the Submodels among them. */
export function withDescendants(model: ArenaModel, ids: Iterable<string>): Set<string> {
  const out = new Set(ids);
  for (const id of [...out]) {
    if (isSubmodel(model.nodes.find(n => n.id === id))) for (const d of descendants(model, id)) out.add(d);
  }
  return out;
}

/**
 * The node that shows `nodeId` on `level`: the node itself, the Submodel on `level`
 * that contains it, or null when it is not on `level` or below.
 */
export function shownAt(model: ArenaModel, nodeId: string, level: Level, byId = byIdMap(model)): string | null {
  let cur = byId.get(nodeId);
  for (let depth = 0; cur && depth < 100; depth++) {
    if (levelOf(cur) === level) return cur.id;
    cur = cur.submodel ? byId.get(cur.submodel) : undefined;
  }
  return null;
}

export interface LevelEdge {
  /** Id of the real connection. */
  id: string;
  source: string;
  target: string;
  sourceHandle: string;
  targetHandle: string;
}

/** A connection that leaves the level: "To <module>" or arrives from outside: "From <module>". */
export interface LevelPort {
  id: string;
  kind: 'to' | 'from';
  /** The module outside the level. */
  moduleId: string;
  label: string;
  position: { x: number; y: number };
}

export interface LevelView {
  nodes: ArenaNode[];
  edges: LevelEdge[];
  ports: LevelPort[];
}

const PORT_GAP = 30;

/** What the canvas shows on a level. */
export function levelView(model: ArenaModel, level: Level): LevelView {
  const byId = byIdMap(model);
  const nodes = model.nodes.filter(n => levelOf(n) === level);
  const edges: LevelEdge[] = [];
  const ports: LevelPort[] = [];
  const portsAt = new Map<string, number>();
  const where = (id: string) => {
    const path = levelPath(model, levelOf(byId.get(id)!));
    return path.length ? ` (${path.map(p => p.config.name).join(' › ')})` : ' (Top-Level)';
  };
  for (const e of model.edges) {
    const s = shownAt(model, e.source, level, byId);
    const t = shownAt(model, e.target, level, byId);
    if ((!s && !t) || s === t) continue;
    const sourceHandle = s === e.source ? e.sourceHandle : 'out';
    const targetHandle = t === e.target ? e.targetHandle : 'in';
    if (s && t) {
      edges.push({ id: e.id, source: s, target: t, sourceHandle, targetHandle });
      continue;
    }
    const inside = byId.get((s ?? t)!)!;
    const k = portsAt.get(`${inside.id}:${s ? 'to' : 'from'}`) ?? 0;
    portsAt.set(`${inside.id}:${s ? 'to' : 'from'}`, k + 1);
    const size = nodeSize(inside);
    if (s) {
      const outside = byId.get(e.target)!;
      const id = `to:${e.id}`;
      ports.push({ id, kind: 'to', moduleId: outside.id, label: `To ${outside.config.name}${where(outside.id)}`,
        position: { x: inside.position.x + size.width + 50, y: inside.position.y + k * PORT_GAP } });
      edges.push({ id: e.id, source: s, target: id, sourceHandle, targetHandle: 'in' });
    } else {
      const outside = byId.get(e.source)!;
      const id = `from:${e.id}`;
      ports.push({ id, kind: 'from', moduleId: outside.id, label: `From ${outside.config.name}${where(outside.id)}`,
        position: { x: inside.position.x - 190, y: inside.position.y + k * PORT_GAP } });
      edges.push({ id: e.id, source: id, target: t!, sourceHandle: 'out', targetHandle });
    }
  }
  return { nodes, edges, ports };
}

/** Every level below the Top-Level as a tree (Navigate panel): [submodel, depth]. */
export function submodelTree(model: ArenaModel): [ArenaNode, number][] {
  const out: [ArenaNode, number][] = [];
  const walk = (level: Level, depth: number) => {
    for (const n of model.nodes) {
      if (isSubmodel(n) && levelOf(n) === level) {
        out.push([n, depth]);
        walk(n.id, depth + 1);
      }
    }
  };
  walk(null, 0);
  return out;
}

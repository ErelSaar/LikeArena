import type { ArenaModel, StationConfig } from '../modules/types';

// Paths of the run animation (Arena: Animate Transfer > Segment / Distance):
// conveyor segments and transporter distances are drawn between the Station
// modules they connect, and conveyed entities follow their conveyor's segments.
// LikeArena draws them as straight lines between the Station modules; Arena lets
// the modeller draw each path with intermediate points (docs/ARENA_REFERENCE.md).

export interface Point { x: number; y: number }

export interface DrawnPath {
  key: string;
  kind: 'conveyor' | 'distance';
  /** Conveyor name, or Distance set name. */
  name: string;
  /** Station names (lower case) at the two ends. */
  from: string;
  to: string;
}

/** Station name (lower case) -> id of the first Station module with that station. */
export function stationNodeIds(model: ArenaModel): Record<string, string> {
  const out: Record<string, string> = {};
  for (const n of model.nodes) {
    if (n.type === 'Station') {
      const st = ((n.config as StationConfig).stationName || n.config.name).toLowerCase();
      out[st] ??= n.id;
    }
  }
  return out;
}

/** The stations of a conveyor's segment set in order (the beginning station first). */
export function conveyorStations(model: ArenaModel, conveyor: string): string[] {
  const c = model.dataModules.conveyors.find(x => x.name.toLowerCase() === conveyor.toLowerCase());
  const set = c && model.dataModules.segments.find(s => s.name.toLowerCase() === c.segmentSet.toLowerCase());
  if (!set) return [];
  return [set.beginningStation, ...set.entries.map(e => e.nextStation)].map(s => s.toLowerCase());
}

/** Conveyor segments and transporter distances to draw (each pair of stations once per set). */
export function transferPaths(model: ArenaModel): DrawnPath[] {
  const paths: DrawnPath[] = [];
  for (const c of model.dataModules.conveyors) {
    const st = conveyorStations(model, c.name);
    for (let i = 0; i + 1 < st.length; i++) {
      paths.push({ key: `conveyor:${c.name}:${i}`, kind: 'conveyor', name: c.name, from: st[i], to: st[i + 1] });
    }
  }
  const sets = new Set(model.dataModules.transporters.map(t => t.distanceSet.toLowerCase()).filter(Boolean));
  for (const d of model.dataModules.distances) {
    if (!sets.has(d.name.toLowerCase())) continue;
    const seen = new Set<string>();
    for (const e of d.entries) {
      const a = e.from.toLowerCase(), b = e.to.toLowerCase();
      const pair = a < b ? `${a}|${b}` : `${b}|${a}`;
      if (a === b || seen.has(pair)) continue;
      seen.add(pair);
      paths.push({ key: `distance:${d.name}:${pair}`, kind: 'distance', name: d.name, from: a, to: b });
    }
  }
  return paths;
}

/**
 * Stations a conveyed entity passes from `from` to `to` (both included): forward along
 * the segments, wrapping around on a loop conveyor (last station = first station).
 */
export function conveyorRoute(stations: string[], from: string, to: string): string[] {
  const a = from.toLowerCase(), b = to.toLowerCase();
  const i = stations.indexOf(a);
  if (i < 0) return [a, b];
  const j = stations.indexOf(b, i + 1);
  if (j > i) return stations.slice(i, j + 1);
  const loop = stations.length > 1 && stations[0] === stations[stations.length - 1];
  const k = loop ? stations.indexOf(b, 1) : -1;
  if (k > 0 && k <= i) return [...stations.slice(i), ...stations.slice(1, k + 1)];
  return [a, b];
}

/** The point at fraction p (0..1) of the length of a polyline. */
export function pointAlong(points: Point[], p: number): Point {
  if (points.length === 0) return { x: 0, y: 0 };
  if (points.length === 1 || p <= 0) return points[0];
  const lengths: number[] = [];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const d = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    lengths.push(d);
    total += d;
  }
  if (total === 0 || p >= 1) return points[points.length - 1];
  let left = p * total;
  for (let i = 0; i < lengths.length; i++) {
    if (left <= lengths[i]) {
      const f = lengths[i] ? left / lengths[i] : 0;
      return { x: points[i].x + (points[i + 1].x - points[i].x) * f, y: points[i].y + (points[i + 1].y - points[i].y) * f };
    }
    left -= lengths[i];
  }
  return points[points.length - 1];
}

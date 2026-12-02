import { describe, it, expect } from 'vitest';
import { conveyorRoute, pointAlong, stationNodeIds, transferPaths } from './paths';
import { parseModelFile } from '../persistence/modelFile';
import type { ArenaModel } from '../modules/types';

function plant(): ArenaModel {
  const station = (id: string, name: string) => ({ id, type: 'Station', position: { x: 0, y: 0 }, config: { name: `S ${name}`, stationName: name } });
  const { model } = parseModelFile(JSON.stringify({
    nodes: [station('sa', 'A'), station('sb', 'B'), station('sc', 'C'), station('sa2', 'A')],
    edges: [],
    dataModules: {
      entities: [],
      transporters: [{ name: 'Forklift', units: 2, velocity: 60, timeUnits: 'Minutes', distanceSet: 'Plant', initialStation: 'A' }],
      distances: [
        { name: 'Plant', entries: [{ from: 'A', to: 'B', distance: 50 }, { from: 'B', to: 'A', distance: 50 }, { from: 'B', to: 'C', distance: 20 }] },
        { name: 'Unused', entries: [{ from: 'A', to: 'C', distance: 9 }] },
      ],
      conveyors: [{ name: 'Belt', segmentSet: 'Line', velocity: 1, timeUnits: 'Minutes', cellSize: 1, type: 'Accumulating', initialStatus: 'Active' }],
      segments: [{ name: 'Line', beginningStation: 'A', entries: [{ nextStation: 'B', length: 10 }, { nextStation: 'C', length: 10 }] }],
    },
  }));
  return model;
}

describe('animation paths', () => {
  it('maps each station to its first Station module', () => {
    expect(stationNodeIds(plant())).toEqual({ a: 'sa', b: 'sb', c: 'sc' });
  });

  it('draws conveyor segments and the distances of transporters once per pair', () => {
    expect(transferPaths(plant()).map(p => [p.kind, p.name, p.from, p.to])).toEqual([
      ['conveyor', 'Belt', 'a', 'b'], ['conveyor', 'Belt', 'b', 'c'],
      ['distance', 'Plant', 'a', 'b'], ['distance', 'Plant', 'b', 'c'],
    ]);
  });

  it('follows a conveyor forward and around a loop', () => {
    expect(conveyorRoute(['a', 'b', 'c'], 'A', 'C')).toEqual(['a', 'b', 'c']);
    expect(conveyorRoute(['a', 'b', 'c', 'a'], 'c', 'b')).toEqual(['c', 'a', 'b']);
    expect(conveyorRoute(['a', 'b', 'c'], 'c', 'a')).toEqual(['c', 'a']);   // not a loop: straight
    expect(conveyorRoute([], 'x', 'y')).toEqual(['x', 'y']);
  });

  it('places a point along a polyline by length', () => {
    const pts = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 30 }];
    expect(pointAlong(pts, 0.125)).toEqual({ x: 5, y: 0 });
    expect(pointAlong(pts, 0.5)).toEqual({ x: 10, y: 10 });
    expect(pointAlong(pts, 1)).toEqual({ x: 10, y: 30 });
    expect(pointAlong(pts, -1)).toEqual({ x: 0, y: 0 });
  });
});

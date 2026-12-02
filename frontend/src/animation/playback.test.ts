import { describe, it, expect } from 'vitest';
import { Playback, travelProgress } from './playback';
import type { SimEvent } from '../store/runStore';

const ev = (time: number, entityId: string, action: string, moduleId: string, data?: Record<string, unknown>): SimEvent =>
  ({ time, entityId, action, moduleId, data });

// e1 arrives at 0 and is served 0-3; e2 arrives at 1, waits until 3, served 3-6.
const SERVICE: SimEvent[] = [
  ev(0, 'e1', 'create', 'c', { type: 'Part' }), ev(0, 'e1', 'enter', 'p'), ev(0, 'e1', 'queue', 'p'),
  ev(0, 'e1', 'seize', 'p', { resources: [['M', 1]] }), ev(0, 'e1', 'delay', 'p', { duration: 3 }),
  ev(1, 'e2', 'create', 'c', { type: 'Part' }), ev(1, 'e2', 'enter', 'p'), ev(1, 'e2', 'queue', 'p'),
  ev(3, 'e1', 'release', 'p', { resources: [['M', 1]] }), ev(3, 'e1', 'dispose', 'd'),
  ev(3, 'e2', 'seize', 'p', { resources: [['M', 1]] }), ev(3, 'e2', 'delay', 'p', { duration: 3 }),
  ev(6, 'e2', 'release', 'p', { resources: [['M', 1]] }), ev(6, 'e2', 'dispose', 'd'),
];

const opts = { stationNodes: {}, resources: { M: 1 } };

describe('animation playback', () => {
  it('shows queues, service, counters and resource state at any time', () => {
    const p = new Playback(SERVICE, opts, 10);
    p.advanceTo(2);
    let s = p.snapshot();
    expect(s.queues.p).toEqual(['e2']);
    expect(s.inService.p).toEqual(['e1']);
    expect(s.created.c).toBe(2);
    expect(s.resources.M).toEqual({ busy: 1, capacity: 1, failed: false });
    p.advanceTo(4);
    s = p.snapshot();
    expect(s.queues.p).toBeUndefined();
    expect(s.inService.p).toEqual(['e2']);
    expect(s.disposed.d).toBe(1);
    p.advanceTo(10);
    s = p.snapshot();
    expect(s.entities).toEqual([]);
    expect(s.resources.M.busy).toBe(0);
    expect(p.finished).toBe(true);
  });

  it('is independent of how time advances (frame rate)', () => {
    const coarse = new Playback(SERVICE, opts, 10);
    coarse.advanceTo(4.5);
    const fine = new Playback(SERVICE, opts, 10);
    for (let t = 0; t <= 4.5; t += 0.01) fine.advanceTo(t);
    fine.advanceTo(4.5);
    expect(fine.snapshot()).toEqual(coarse.snapshot());
  });

  it('steps from event time to event time and can rewind', () => {
    const p = new Playback(SERVICE, opts, 10);
    expect(p.nextEventTime()).toBe(0);
    p.advanceTo(0);
    expect(p.nextEventTime()).toBe(1);
    p.advanceTo(p.nextEventTime()!);
    expect(p.snapshot().queues.p).toEqual(['e2']);
    p.advanceTo(0.5);   // going back replays from the start
    expect(p.snapshot().queues.p).toBeUndefined();
  });

  it('interpolates travel to the destination station and handles batches and failures', () => {
    const events: SimEvent[] = [
      ev(0, 'e1', 'create', 'c'), ev(0, 'e1', 'route', 'r', { to: 'Dock', duration: 4 }), ev(4, 'e1', 'station', 'sd'),
      ev(5, 'e2', 'create', 'c'), ev(5, 'e3', 'create', 'c'),
      ev(5, 'e2', 'batch_wait', 'b'), ev(5, 'e3', 'batch_wait', 'b'), ev(5, 'e4', 'batch', 'b', { members: ['e2', 'e3'], type: 'Box' }),
      ev(6, '', 'fail', '', { resource: 'M' }), ev(7, '', 'capacity', '', { resource: 'M', capacity: 3 }),
    ];
    const p = new Playback(events, { stationNodes: { dock: 'sd' }, resources: { M: 1 } }, 10);
    p.advanceTo(1);
    const traveller = p.snapshot().entities.find(e => e.id === 'e1')!;
    expect(traveller.phase).toBe('travel');
    expect(traveller.travel).toEqual({ from: 'r', to: 'sd', start: 0, end: 4 });
    expect(travelProgress(traveller, 1)).toBe(0.25);
    p.advanceTo(7);
    const s = p.snapshot();
    expect(s.entities.find(e => e.id === 'e1')!.module).toBe('sd');
    expect(s.entities.map(e => e.id).sort()).toEqual(['e1', 'e4']);
    expect(s.entities.find(e => e.id === 'e4')!.type).toBe('Box');
    expect(s.resources.M).toEqual({ busy: 0, capacity: 3, failed: true });
  });
});

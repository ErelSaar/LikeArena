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

  it('plays a log that arrives in pages exactly like the whole log', () => {
    const whole = new Playback(SERVICE, opts, 10);
    const paged = new Playback(SERVICE.slice(0, 6), opts, 10);
    paged.more = true;
    paged.advanceTo(5);                       // waits at the last loaded event (t = 1)
    expect(paged.currentTime).toBe(1);
    expect(paged.waitingForEvents).toBe(true);
    expect(paged.finished).toBe(false);
    paged.append(SERVICE.slice(6, 10));
    paged.advanceTo(2);
    paged.append(SERVICE.slice(10));         // the shown events are forgotten
    paged.more = false;
    for (const t of [2.5, 4, 10]) {
      whole.advanceTo(t);
      paged.advanceTo(t);
      expect(paged.snapshot()).toEqual(whole.snapshot());
    }
    expect(paged.finished).toBe(true);
    paged.advanceTo(1);                       // the start of a paged log is no longer kept
    expect(paged.currentTime).toBe(10);
  });

  it('starts travel at the station it leaves and completes a conveyor trip from the next page', () => {
    const stations = { stationNodes: { a: 'sa', b: 'sb' }, resources: {} };
    const p = new Playback([ev(0, 'e1', 'create', 'c'), ev(0, 'e1', 'convey', 'cv', { frm: 'A', to: 'B', conveyor: 'Belt' })], stations, 20);
    p.more = true;
    p.advanceTo(0);
    let e1 = p.snapshot().entities[0];
    expect(e1.travel).toEqual({ from: 'sa', to: 'sb', start: 0, end: Infinity, conveyor: 'Belt' });
    p.append([ev(8, 'e1', 'station', 'sb')]);
    p.advanceTo(0);
    e1 = p.snapshot().entities[0];
    expect(e1.travel!.end).toBe(8);
    expect(travelProgress(e1, 2)).toBe(0.25);
  });

  it('tracks transporter vehicles: parked, moving empty and moving loaded', () => {
    const stations = { stationNodes: { a: 'sa', b: 'sb' }, resources: {} };
    const p = new Playback([
      ev(0, '', 'vehicle', '', { transporter: 'Forklift', unit: 1, frm: 'A', to: 'A', duration: 0 }),
      ev(0, '', 'vehicle', '', { transporter: 'Forklift', unit: 2, frm: 'B', to: 'B', duration: 0 }),
      ev(1, '', 'vehicle', '', { transporter: 'Forklift', unit: 2, frm: 'B', to: 'A', duration: 2 }),
      ev(3, '', 'vehicle', '', { transporter: 'Forklift', unit: 2, frm: 'A', to: 'B', duration: 2, loaded: 'e1' }),
      ev(4, '', 'vehicle', '', { transporter: 'Ghost', unit: 1, frm: 'X', to: 'Y', duration: 1 }),
    ], stations, 10);
    p.advanceTo(0);
    expect(p.snapshot().vehicles.map(v => [v.key, v.at, v.travel])).toEqual([['Forklift#1', 'sa', undefined], ['Forklift#2', 'sb', undefined]]);
    p.advanceTo(2);
    const empty = p.snapshot().vehicles[1];
    expect(empty.travel).toEqual({ from: 'sb', to: 'sa', start: 1, end: 3 });
    expect(travelProgress(empty, 2)).toBe(0.5);
    p.advanceTo(4);
    const loaded = p.snapshot().vehicles;
    expect(loaded).toHaveLength(2);           // no Station modules for Ghost: not drawn
    expect(loaded[1]).toMatchObject({ at: 'sb', loaded: 'e1', travel: { from: 'sa', to: 'sb', start: 3, end: 5 } });
  });

  it('follows the named state of a resource with a StateSet', () => {
    const p = new Playback([
      ev(0, '', 'state', '', { resource: 'Lathe', state: 'Waiting', kind: 'idle' }),
      ev(50, '', 'state', '', { resource: 'Lathe', state: 'Smoking Break', kind: 'inactive' }),
    ], { stationNodes: {}, resources: { Lathe: 1 } }, 100);
    p.advanceTo(10);
    expect(p.snapshot().resources.Lathe).toMatchObject({ state: 'Waiting', stateKind: 'idle' });
    p.advanceTo(60);
    expect(p.snapshot().resources.Lathe).toMatchObject({ state: 'Smoking Break', stateKind: 'inactive', capacity: 1 });
  });
});

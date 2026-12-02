import { describe, it, expect } from 'vitest';
import { Playback } from './playback';
import { pictureName, PICTURES } from './pictureNames';
import { describeStep } from './controller';
import { defaultModel, defaultProcess } from '../modules/defaults';
import type { SimEvent } from '../store/runStore';

const ev = (time: number, entityId: string, action: string, moduleId: string, data?: Record<string, unknown>): SimEvent =>
  ({ time, entityId, action, moduleId, data });

const opts = { stationNodes: {}, resources: { M: 1 } };

describe('entity pictures', () => {
  it('normalises picture names like Arena (Picture.Report)', () => {
    expect(pictureName('picture.red ball')).toBe('Red Ball');
    expect(pictureName(' Report ')).toBe('Report');
    expect(pictureName('Unicorn')).toBe('Unicorn');
    expect(PICTURES).toContain('Truck');
  });

  it('playback follows the picture sent at create and by Assign Picture, also across a batch', () => {
    const p = new Playback([
      ev(0, 'e1', 'create', 'c', { type: 'Part', picture: 'Box' }),
      ev(1, 'e1', 'assign', 'a', { type: 'Part', picture: 'Red Ball' }),
      ev(2, 'e1', 'queue', 'q'),
      ev(3, 'e1', 'batch_wait', 'b'), ev(3, 'e9', 'batch', 'b', { members: ['e1'], type: 'Part', picture: 'Package' }),
      ev(4, 'e1', 'split', 's', { type: 'Part' }),
    ], opts, 5);
    p.advanceTo(0);
    expect(p.snapshot().entities[0].picture).toBe('Box');
    p.advanceTo(2);
    expect(p.snapshot().entities.find(e => e.id === 'e1')!.picture).toBe('Red Ball');
    p.advanceTo(3);
    expect(p.snapshot().entities.map(e => [e.id, e.picture])).toEqual([['e9', 'Package']]);
    p.advanceTo(4);
    expect(p.snapshot().entities.find(e => e.id === 'e1')!.picture).toBe('Red Ball');
  });
});

describe('Step', () => {
  // e1 and e2 are both created at time 0: one Step shows one entity's move.
  const events = [
    ev(0, 'e1', 'create', 'c', { type: 'Customer' }), ev(0, 'e1', 'queue', 'p'), ev(0, 'e1', 'seize', 'p', { resources: [['M', 1]] }),
    ev(0, '', 'watch', 'v', { key: 'v:0', v: 1 }),
    ev(0, 'e2', 'create', 'c', { type: 'Customer' }), ev(0, 'e2', 'queue', 'p'),
    ev(2, 'e1', 'release', 'p', { resources: [['M', 1]] }),
  ];

  it('moves one entity at a time and records what it did', () => {
    const p = new Playback(events, opts, 5);
    expect(p.stepEvent()).toBe(true);
    let s = p.snapshot();
    expect(s.lastEvents.map(e => `${e.entityId}:${e.action}`)).toEqual(['e1:create', 'e1:queue', 'e1:seize']);
    expect(s.inService.p).toEqual(['e1']);
    expect(s.queues.p).toBeUndefined();
    expect(p.stepEvent()).toBe(true);
    s = p.snapshot();
    expect(s.watch['v:0'].v).toEqual([1]);   // system events at that time come along
    expect(s.lastEvents.map(e => `${e.entityId}:${e.action}`)).toEqual(['e2:create', 'e2:queue']);
    expect(s.time).toBe(0);
    expect(p.stepEvent()).toBe(true);
    expect(p.snapshot().time).toBe(2);
    expect(p.stepEvent()).toBe(false);
  });

  it('describes the step for the status bar', () => {
    const m = defaultModel();
    m.nodes = [{ id: 'p', type: 'Process', position: { x: 0, y: 0 }, config: { ...defaultProcess(), name: 'Teller' } }];
    const p = new Playback(events, opts, 5);
    p.stepEvent();
    expect(describeStep(p.snapshot(), m)).toBe('Step: entity 1 (Customer) seizes at Teller — t = 0');
  });
});

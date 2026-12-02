import { describe, expect, it } from 'vitest';
import type { SimResults } from '../store/runStore';
import { fmt, repNames, repValue, toCsv, toReplicationCsv, type RepValues } from './reportData';

const s = (average: number) => ({ average, halfWidth: null, minimum: average, maximum: average });

function results(): SimResults {
  return {
    replications: 2, baseTimeUnit: 'Minutes', replicationLength: 100, warmup: 0, seed: 1, endTimes: [100, 100],
    summary: {
      system: [], entities: [], processes: [], transporters: [], conveyors: [], tallies: [], counters: [], variables: [],
      frequencies: [{ name: 'Teller: Smoking Break', stats: { Percent: s(12.5), Occurrences: s(3), AverageTime: s(10) } }],
      queues: [{ name: 'B.Queue', stats: { WaitingTime: s(1) } }, { name: 'A.Queue', stats: { WaitingTime: s(2) } }],
      resources: [{ name: 'Teller', stats: { InstantaneousUtilization: s(0.5) } }],
    },
    histograms: { tallies: {}, variables: {} },
    perReplication: [
      { endTime: 100, queues: { 'A.Queue': { WaitingTime: 2.5 }, 'B.Queue': { WaitingTime: 1.25, MaxWaitingTime: 4 } },
        resources: { Teller: { InstantaneousUtilization: 0.4 } } },
      { endTime: 100, queues: { 'A.Queue': { WaitingTime: null }, 'B.Queue': { WaitingTime: 0.75 } },
        resources: { Teller: { InstantaneousUtilization: 0.6 } } },
    ],
  };
}

describe('Category by Replication', () => {
  it('lists the elements of a replication in the order of the summary', () => {
    const r = results();
    expect(repNames(r, r.perReplication[0] as RepValues, 'queues')).toEqual(['B.Queue', 'A.Queue']);
    expect(repNames(r, r.perReplication[0] as RepValues, 'counters')).toEqual([]);
  });

  it('reads a value, null (no observations) or missing', () => {
    const rep = results().perReplication[1] as RepValues;
    expect(repValue(rep, 'queues', 'B.Queue', 'WaitingTime')).toBe(0.75);
    expect(repValue(rep, 'queues', 'A.Queue', 'WaitingTime')).toBeNull();
    expect(repValue(rep, 'queues', 'A.Queue', 'MaxWaitingTime')).toBeUndefined();
  });

  it('exports every statistic of every replication', () => {
    const lines = toReplicationCsv(results()).split('\n');
    expect(lines[0]).toBe('Replication,Category,Name,Statistic,Value');
    expect(lines).toContain('1,Queue,B.Queue,Waiting Time,1.25');
    expect(lines).toContain('1,Queue,B.Queue,Maximum Waiting Time,4');
    expect(lines).toContain('2,Queue,A.Queue,Waiting Time,');
    expect(lines).toContain('2,Resource,Teller,Instantaneous Utilization,0.6');
    expect(lines.filter(l => l.startsWith('2,'))).toHaveLength(3);
  });
});

describe('Frequencies (resource states)', () => {
  it('reports the percent, occurrences and average time of each state', () => {
    const lines = toCsv(results()).split('\n');
    expect(lines).toContain('Frequencies — Resource States,Teller: Smoking Break,Standard Percent,12.5,Insufficient,12.5,12.5');
    expect(lines).toContain('Frequencies — Resource States,Teller: Smoking Break,Number of Occurrences,3,Insufficient,3,3');
    expect(fmt(12.5, 'percent')).toBe('12.50');
  });
});

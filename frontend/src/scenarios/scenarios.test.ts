import { describe, expect, it } from 'vitest';
import { defaultModel } from '../modules/defaults';
import type { ArenaModel, Scenario, ScenarioSet } from '../modules/types';
import {
  applyScenario, availableControls, compareMeans, controlDefault, emptyScenarioSet, identifyBest, meanInterval,
  responseValues, responsesIn, statLabel, tQuantile975,
} from './scenarios';

function bank(): ArenaModel {
  const m = defaultModel();
  m.dataModules.resources = [
    { name: 'Teller', type: 'Fixed Capacity', capacity: 2, costPerBusy: 0, costPerHour: 0, costPerUse: 0 },
    { name: 'Guard', type: 'Infinite Capacity', capacity: 1, costPerBusy: 0, costPerHour: 0, costPerUse: 0 },
  ];
  m.dataModules.variables = [{ name: 'Limit', initialValue: 7 }];
  return m;
}

const scenario = (values: Record<string, string>, extra: Partial<Scenario> = {}): Scenario =>
  ({ id: 's1', name: 'S1', include: true, program: '', values, replications: 10, ...extra });

describe('Process Analyzer scenarios', () => {
  it('lists Fixed Capacity resources and variables as controls', () => {
    expect(availableControls(bank())).toEqual([{ kind: 'resource', name: 'Teller' }, { kind: 'variable', name: 'Limit' }]);
    expect(controlDefault(bank(), { kind: 'resource', name: 'Teller' })).toBe('2');
  });

  it('applies control values and replications to a copy of the model', () => {
    const base = bank();
    const set: ScenarioSet = { ...emptyScenarioSet(), controls: [{ kind: 'resource', name: 'Teller' }, { kind: 'variable', name: 'Limit' }] };
    const { model, error } = applyScenario(base, set, scenario({ 'resource:Teller': '3', 'variable:Limit': '9' }, { replications: 5 }));
    expect(error).toBeUndefined();
    expect(model!.dataModules.resources[0].capacity).toBe(3);
    expect(model!.dataModules.variables[0].initialValue).toBe(9);
    expect(model!.runSetup.replications).toBe(5);
    expect(base.dataModules.resources[0].capacity).toBe(2);   // base unchanged
    // empty cell = the model's own value
    expect(applyScenario(base, set, scenario({})).model!.dataModules.resources[0].capacity).toBe(2);
  });

  it('rejects invalid values and missing elements', () => {
    const set: ScenarioSet = { ...emptyScenarioSet(), controls: [{ kind: 'resource', name: 'Teller' }, { kind: 'resource', name: 'Nurse' }] };
    expect(applyScenario(bank(), set, scenario({ 'resource:Teller': '1.5' })).error).toMatch(/whole number/);
    expect(applyScenario(bank(), set, scenario({ 'resource:Nurse': '2' })).error).toMatch(/'Nurse' is not in this model/);
    expect(applyScenario(bank(), set, scenario({}, { program: 'gone' })).error).toMatch(/removed/);
  });

  it('runs an attached program instead of this model', () => {
    const other = bank();
    other.dataModules.resources[0].capacity = 4;
    const set: ScenarioSet = { ...emptyScenarioSet(), programs: [{ id: 'p1', name: 'Two Queues', model: other }] };
    const { model } = applyScenario(bank(), set, scenario({}, { program: 'p1' }));
    expect(model!.dataModules.resources[0].capacity).toBe(4);
  });

  it('reads response values per replication', () => {
    const reps = [
      { queues: { 'Q': { WaitingTime: 2 } }, system: { System: { NumberOut: 10 } } },
      { queues: { 'Q': { WaitingTime: null } }, system: { System: { NumberOut: 12 } } },
    ];
    expect(responseValues(reps, { category: 'queues', name: 'Q', stat: 'WaitingTime' })).toEqual([2]);
    expect(responsesIn(reps).map(r => r.stat)).toEqual(['WaitingTime', 'NumberOut']);
    expect(statLabel('VACost')).toBe('VA Cost');
    expect(statLabel('WaitingTime')).toBe('Waiting Time');
  });
});

describe('comparison statistics', () => {
  it('t quantiles match the table and the large-df approximation', () => {
    expect(tQuantile975(1)).toBeCloseTo(12.706, 3);
    expect(tQuantile975(9)).toBeCloseTo(2.262, 3);
    expect(tQuantile975(60)).toBeCloseTo(2.0003, 3);
    expect(tQuantile975(1000)).toBeCloseTo(1.9623, 3);
  });

  it('confidence interval of a mean', () => {
    const ci = meanInterval([1, 2, 3, 4, 5])!;
    expect(ci.mean).toBe(3);
    expect(ci.halfWidth!).toBeCloseTo(2.7764 * Math.sqrt(2.5 / 5), 4);
    expect(meanInterval([4])!.halfWidth).toBeNull();
  });

  it('paired-t uses replication-by-replication differences', () => {
    // Large spread between replications but a constant difference of 1: clearly different when paired.
    const a = [10, 20, 30, 40, 50];
    const b = [9, 19, 29, 39, 49];
    const c = compareMeans(a, b)!;
    expect(c.method).toBe('paired-t');
    expect(c.diff).toBeCloseTo(1);
    expect(c.halfWidth).toBeCloseTo(0);
    expect(c.significant).toBe(true);
  });

  it('Welch interval for different numbers of replications', () => {
    const c = compareMeans([10, 20, 30, 40, 50], [9, 19, 29, 39])!;
    expect(c.method).toBe('welch');
    expect(c.significant).toBe(false);
    expect(compareMeans([1], [2, 3])).toBeNull();
  });

  it('identifies the best scenario and those not significantly different from it', () => {
    const r = identifyBest([
      { id: 'a', values: [5, 6, 7, 6, 5] },
      { id: 'b', values: [5.1, 6.2, 7.1, 6.1, 5.2] },
      { id: 'c', values: [9, 10, 11, 10, 9] },
    ], 'min')!;
    expect(r.best).toBe('a');
    expect(r.tied).toEqual([]);   // b is always a little higher: paired-t says it is worse
    const mx = identifyBest([{ id: 'a', values: [1, 2] }, { id: 'c', values: [9, 10] }], 'max')!;
    expect(mx.best).toBe('c');
  });
});

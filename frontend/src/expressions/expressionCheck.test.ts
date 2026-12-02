import { describe, expect, it } from 'vitest';
import { defaultModel } from '../modules/defaults';
import type { ModuleConfig } from '../modules/types';
import { builderCategories, insertAt, withDraft, type ModelNames } from './expressionCheck';

const names: ModelNames = {
  variables: [{ name: 'Limit', rows: 0, columns: 0 }, { name: 'Bins', rows: 3, columns: 0 }, { name: 'Table', rows: 2, columns: 2 }],
  attributes: ['Size'], queues: ['Process 1.Queue'], resources: ['Teller'], counters: ['Served'],
  stations: ['Dock'], sequences: ['Route A'],
};

describe('Expression Builder', () => {
  it('offers the model names with Arena functions', () => {
    const cats = Object.fromEntries(builderCategories(names).map(c => [c.id, c]));
    expect(cats.queues.items.map(i => i.insert)).toEqual(['NQ(Process 1.Queue)|']);
    expect(cats.resources.items.map(i => i.label)).toEqual(['NR(Teller)', 'MR(Teller)']);
    expect(cats.counters.items[0].insert).toBe('NC(Served)|');
    expect(cats.variables.items.map(i => i.insert)).toEqual(['Limit|', 'Bins(1)|', 'Table(1, 1)|']);
    expect(cats.attributes.items[0].insert).toBe('Size|');
    expect(cats.stations.items.map(i => i.label)).toEqual(['Dock', 'Route A']);
    expect(cats.distributions.items.find(i => i.label.startsWith('TRIA'))!.insert).toBe('TRIA(1, 2, 3)|');
  });

  it('says why a category is empty', () => {
    const empty = { ...names, queues: [] };
    expect(builderCategories(empty).find(c => c.id === 'queues')!.empty).toBe('No queues in this model.');
    expect(builderCategories(undefined).find(c => c.id === 'queues')!.empty).toMatch(/not reachable/);
  });

  it('inserts at the cursor, over the selection, and places the cursor at the mark', () => {
    expect(insertAt('x + ', 4, 4, 'NQ(Q)|')).toEqual({ text: 'x + NQ(Q)', cursor: 9 });
    expect(insertAt('a b', 0, 1, 'ABS(|)')).toEqual({ text: 'ABS() b', cursor: 4 });
    expect(insertAt('', 0, 0, 'TNOW')).toEqual({ text: 'TNOW', cursor: 4 });
  });

  it('checks names against the dialog draft, not only the saved model', () => {
    const m = defaultModel();
    m.nodes = [{ id: 'a', type: 'Assign', position: { x: 0, y: 0 }, config: { name: 'Assign 1', assignments: [] } as unknown as ModuleConfig }];
    const draft = { name: 'Assign 1', assignments: [{ type: 'Attribute', attributeName: 'Size', value: '1' }] } as unknown as ModuleConfig;
    expect(withDraft(m, 'a', draft).nodes[0].config).toBe(draft);
    expect(withDraft(m, null, draft)).toBe(m);
    expect(m.nodes[0].config).not.toBe(draft);
  });
});

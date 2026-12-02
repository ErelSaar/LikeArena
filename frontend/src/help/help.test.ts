import { describe, expect, it } from 'vitest';
import { parseModelFile } from '../persistence/modelFile';
import { defaultConfigFor } from '../modules/defaults';
import type { ModuleType } from '../modules/types';
import { EXAMPLES } from './examplesIndex';
import { HELP_TOPICS, helpTopicForDialog, topicForModule } from './helpTopics';

// The example files as text, by name.
const FILES: Record<string, string> = Object.fromEntries(Object.entries(
  import.meta.glob('../../public/examples/*.likearena', { query: '?raw', import: 'default', eager: true }) as Record<string, string>,
).map(([path, text]) => [path.split('/').pop()!, text]));

describe('booklet examples', () => {
  it('lists every example file', () => {
    expect(EXAMPLES.map(e => e.file).sort()).toEqual(Object.keys(FILES).sort());
  });

  it.each(EXAMPLES.map(e => [e.file]))('%s opens without repairs', file => {
    const parsed = parseModelFile(FILES[file]);
    expect(parsed.warnings).toEqual([]);
    expect(parsed.model.nodes.length).toBeGreaterThan(3);
    expect(parsed.model.metadata.title).toBe(EXAMPLES.find(e => e.file === file)!.title);
  });
});

describe('help', () => {
  const MODULES: ModuleType[] = ['Create', 'Dispose', 'Process', 'Decide', 'Batch', 'Separate', 'Assign', 'Record',
    'Station', 'Route', 'Request', 'Transport', 'Free', 'Access', 'Convey', 'Exit', 'Start', 'Stop', 'ReadWrite',
    'Hold', 'Signal', 'Seize', 'Delay', 'Release', 'Match', 'Clock', 'Date', 'Variable', 'Level', 'Plot', 'Histogram',
    'AnimQueue', 'AnimResource', 'Line', 'Box', 'Ellipse', 'Text', 'Submodel'];

  it('has a topic for every module type', () => {
    for (const m of MODULES) {
      expect(defaultConfigFor(m)).toBeTruthy();
      expect(topicForModule(m)).toBe(m);
    }
    expect(topicForModule(null)).toBe('index');
    expect(helpTopicForDialog('RunSetup')).toBe('run');
    expect(helpTopicForDialog('Find')).toBe('index');
  });

  it('links only to existing examples, and topic ids are unique', () => {
    const files = new Set(EXAMPLES.map(e => e.file));
    for (const t of HELP_TOPICS) for (const f of t.examples ?? []) expect(files.has(f)).toBe(true);
    expect(new Set(HELP_TOPICS.map(t => t.id)).size).toBe(HELP_TOPICS.length);
  });
});

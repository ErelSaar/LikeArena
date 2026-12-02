import { describe, it, expect, beforeEach } from 'vitest';
import { useModelStore } from '../store/modelStore';
import { findReferences } from './references';
import { refOptions } from './transferSchema';
import { parseModelFile, serializeModel } from '../persistence/modelFile';

const s = () => useModelStore.getState();
beforeEach(() => s().newModel());

describe('StateSets', () => {
  it('renaming a StateSet or a failure updates the resources and states that use it', () => {
    s().addDataRow('failures', { name: 'Jam', type: 'Time', count: '', upTime: '60', upTimeUnits: 'Minutes', downTime: '5', downTimeUnits: 'Minutes' });
    s().addDataRow('stateSets', { name: 'Machine States', states: [{ state: 'Working', autoState: 'Busy' }, { state: 'Jammed', autoState: 'Jam' }] });
    s().addDataRow('resources', { name: 'Lathe', type: 'Fixed Capacity', capacity: 1, costPerBusy: 0, costPerHour: 0, costPerUse: 0, stateSet: 'Machine States' });
    expect(findReferences(s().model, 'stateSets', 'Machine States')).toEqual(['Resource "Lathe"']);
    expect(findReferences(s().model, 'failures', 'Jam')).toEqual(['StateSet "Machine States"']);
    expect(refOptions(s().model, 'states')).toEqual(['Working', 'Jammed']);

    s().updateDataRow('stateSets', 0, { ...s().model.dataModules.stateSets[0], name: 'Lathe States' });
    s().updateDataRow('failures', 0, { ...s().model.dataModules.failures[0], name: 'Chip Jam' });
    expect(s().model.dataModules.resources.find(r => r.name === 'Lathe')!.stateSet).toBe('Lathe States');
    expect(s().model.dataModules.stateSets[0].states[1].autoState).toBe('Chip Jam');
  });

  it('are saved, and files from older versions get an empty list', () => {
    s().addDataRow('stateSets', { name: 'S', states: [{ state: 'Smoking Break', autoState: 'Inactive' }] });
    const { model } = parseModelFile(serializeModel(s().model));
    expect(model.dataModules.stateSets).toEqual(s().model.dataModules.stateSets);
    expect(parseModelFile(JSON.stringify({ nodes: [], edges: [], dataModules: { entities: [] } })).model.dataModules.stateSets).toEqual([]);
  });
});

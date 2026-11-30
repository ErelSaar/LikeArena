import { describe, it, expect, beforeEach } from 'vitest';
import { useModelStore } from '../store/modelStore';
import { exitsOf } from './exits';
import { findReferences } from './references';
import { refOptions } from './transferSchema';
import { parseModelFile, serializeModel } from '../persistence/modelFile';
import type { RequestConfig, StationConfig } from './types';

const s = () => useModelStore.getState();
beforeEach(() => s().newModel());

describe('Advanced Transfer in the editor', () => {
  it('a new Station defines a station with its own name; Route/Transport/Convey have no exit point', () => {
    const st = s().addNode('Station', { x: 0, y: 0 });
    expect((st.config as StationConfig).stationName).toBe('Station 1');
    expect(refOptions(s().model, 'stations')).toEqual(['Station 1']);
    for (const t of ['Route', 'Transport', 'Convey'] as const) {
      expect(exitsOf({ type: t, config: s().addNode(t, { x: 0, y: 0 }).config })).toEqual([]);
    }
    expect(exitsOf({ type: 'Request', config: s().addNode('Request', { x: 0, y: 0 }).config }).map(e => e.id)).toEqual(['out']);
  });

  it('renaming a transporter / distance set updates the modules and rows that use it', () => {
    s().addDataRow('distances', { name: 'Plant', entries: [] });
    s().addDataRow('transporters', { name: 'Forklift', units: 2, velocity: 60, timeUnits: 'Minutes', distanceSet: 'Plant', initialStation: 'A' });
    const rq = s().addNode('Request', { x: 0, y: 0 });
    s().updateNodeConfig(rq.id, { ...(rq.config as RequestConfig), transporterName: 'Forklift' });
    expect(findReferences(s().model, 'transporters', 'Forklift')).toEqual(['Request module "Request 1"']);
    expect(findReferences(s().model, 'distances', 'Plant')).toEqual(['Transporter "Forklift"']);
    s().updateDataRow('transporters', 0, { ...s().model.dataModules.transporters[0], name: 'Truck' });
    expect((s().model.nodes[0].config as RequestConfig).transporterName).toBe('Truck');
    s().updateDataRow('distances', 0, { ...s().model.dataModules.distances[0], name: 'Yard' });
    expect(s().model.dataModules.transporters[0].distanceSet).toBe('Yard');
  });

  it('saves and reopens transfer modules and data (files from older versions get empty lists)', () => {
    s().addNode('Station', { x: 0, y: 0 });
    s().addNode('Convey', { x: 0, y: 0 });
    s().addDataRow('files', { name: 'Orders', content: '1,2\n', delimiter: 'Comma', skipHeader: false, endOfFile: 'Rewind' });
    const { model } = parseModelFile(serializeModel(s().model));
    expect(model).toEqual(s().model);
    const old = parseModelFile(JSON.stringify({ nodes: [], edges: [], dataModules: { entities: [] } })).model;
    expect(old.dataModules.conveyors).toEqual([]);
    expect(old.dataModules.files).toEqual([]);
  });
});

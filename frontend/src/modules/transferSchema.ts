import type { ArenaModel, ModuleType, StationConfig } from './types';

// Field definitions for the Advanced Transfer / Advanced Process modules. One
// schema drives both the module dialog and the module spreadsheet.

export type RefKind = 'stations' | 'transporters' | 'conveyors' | 'files' | 'sequences' | 'resources';

export interface FieldDef {
  key: string;
  label: string;
  kind: 'text' | 'select' | 'dist' | 'ref' | 'targets' | 'resources';
  options?: string[];
  ref?: RefKind;
  help?: string;
  visible?: (c: Record<string, unknown>) => boolean;
}

const destination: FieldDef[] = [
  { key: 'destinationType', label: 'Destination Type', kind: 'select', options: ['Station', 'By Sequence', 'Attribute', 'Expression'] },
  { key: 'stationName', label: 'Station Name', kind: 'ref', ref: 'stations', visible: c => c.destinationType === 'Station' },
  { key: 'attributeName', label: 'Attribute Name', kind: 'text', visible: c => c.destinationType === 'Attribute',
    help: 'Attribute holding the station number (station names can be assigned directly).' },
  { key: 'expression', label: 'Expression', kind: 'text', visible: c => c.destinationType === 'Expression',
    help: 'Evaluates to a station number; a station name can be used, e.g. Dock.' },
];

const transporter: FieldDef = { key: 'transporterName', label: 'Transporter Name', kind: 'ref', ref: 'transporters' };
const conveyor: FieldDef = { key: 'conveyorName', label: 'Conveyor Name', kind: 'ref', ref: 'conveyors' };

export const TRANSFER_SCHEMA: Partial<Record<ModuleType, FieldDef[]>> = {
  Station: [{ key: 'stationName', label: 'Station Name', kind: 'text', help: 'Entities sent to this station continue here.' }],
  Route: [{ key: 'routeTime', label: 'Route Time', kind: 'dist' }, ...destination],
  Request: [
    transporter,
    { key: 'selectionRule', label: 'Selection Rule', kind: 'select', options: ['Cyclical', 'Random', 'Preferred Order', 'Smallest Distance', 'Largest Distance'] },
    { key: 'priority', label: 'Priority', kind: 'select', options: ['High(1)', 'Medium(2)', 'Low(3)'] },
  ],
  Transport: [transporter, ...destination],
  Free: [transporter],
  Access: [conveyor, { key: 'numberOfCells', label: '# of Cells', kind: 'text', help: 'Cells the entity occupies (number or expression).' }],
  Convey: [conveyor, ...destination],
  Exit: [conveyor],
  Start: [conveyor],
  Stop: [conveyor],
  ReadWrite: [
    { key: 'type', label: 'Type', kind: 'select', options: ['Read from File'] },
    { key: 'fileName', label: 'Arena File Name', kind: 'ref', ref: 'files' },
    { key: 'assignments', label: 'Assignments', kind: 'targets',
      help: 'Each record (line) of the file is read into these attributes / variables, in order.' },
  ],
  Hold: [
    { key: 'type', label: 'Type', kind: 'select', options: ['Wait for Signal', 'Scan for Condition'] },
    { key: 'waitForValue', label: 'Wait for Value', kind: 'text', visible: c => c.type !== 'Scan for Condition',
      help: 'Signal code the entity waits for (expression).' },
    { key: 'limit', label: 'Limit', kind: 'text', visible: c => c.type !== 'Scan for Condition',
      help: 'Most entities released per signal (empty = all).' },
    { key: 'condition', label: 'Condition', kind: 'text', visible: c => c.type === 'Scan for Condition',
      help: 'Entities wait until this is true, e.g. NQ(Inside.Queue) < 50 or Open == 1.' },
  ],
  Signal: [
    { key: 'signalValue', label: 'Signal Value', kind: 'text' },
    { key: 'limit', label: 'Limit', kind: 'text', help: 'Most entities released from each Hold (empty = all).' },
  ],
  Seize: [
    { key: 'priority', label: 'Priority', kind: 'select', options: ['High(1)', 'Medium(2)', 'Low(3)'] },
    { key: 'resources', label: 'Resources', kind: 'resources' },
  ],
  Delay: [
    { key: 'delay', label: 'Delay Time', kind: 'dist' },
    { key: 'allocation', label: 'Allocation', kind: 'select', options: ['Value Added', 'Non-Value Added', 'Transfer', 'Wait', 'Other'] },
  ],
  Release: [{ key: 'resources', label: 'Resources', kind: 'resources' }],
  Match: [
    { key: 'numberToMatch', label: 'Number to Match', kind: 'select', options: ['2', '3', '4', '5'] },
    { key: 'matchType', label: 'Type', kind: 'select', options: ['Any Entities', 'Based on Attribute'] },
    { key: 'attributeName', label: 'Attribute Name', kind: 'text', visible: c => c.matchType === 'Based on Attribute' },
  ],
};

export const TRANSFER_TYPES = ['Station', 'Route', 'Request', 'Transport', 'Free', 'Access', 'Convey', 'Exit', 'Start', 'Stop'] as const;

/** Names available for a reference field. */
export function refOptions(model: ArenaModel, ref: RefKind): string[] {
  switch (ref) {
    case 'stations':
      return [...new Set(model.nodes.filter(n => n.type === 'Station')
        .map(n => (n.config as StationConfig).stationName || n.config.name))];
    case 'transporters': return model.dataModules.transporters.map(t => t.name);
    case 'conveyors': return model.dataModules.conveyors.map(c => c.name);
    case 'files': return model.dataModules.files.map(f => f.name);
    case 'sequences': return model.dataModules.sequences.map(s => s.name);
    case 'resources': return model.dataModules.resources.map(r => r.name);
  }
}

import type { ArenaModel, ModuleType, StationConfig } from './types';

// Field definitions for the Advanced Transfer / Advanced Process modules. One
// schema drives both the module dialog and the module spreadsheet.

export type RefKind = 'stations' | 'transporters' | 'conveyors' | 'files' | 'sequences';

export interface FieldDef {
  key: string;
  label: string;
  kind: 'text' | 'select' | 'dist' | 'ref' | 'targets';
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
  }
}

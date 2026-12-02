import type { ModuleType } from '../modules/types';

// Help (F1): one topic per module, as in Arena's module help, plus general
// topics. The text describes what LikeArena does (see docs/ARENA_REFERENCE.md
// for the differences from Arena).

export interface HelpTopic {
  id: string;
  title: string;
  group: 'General' | 'Basic Process' | 'Advanced Transfer' | 'Advanced Process' | 'Animate and Draw';
  text: string[];
  fields?: [string, string][];
  /** Example models (frontend/public/examples) that use it. */
  examples?: string[];
}

const T = (id: string, group: HelpTopic['group'], title: string, text: string[], fields?: [string, string][], examples?: string[]): HelpTopic =>
  ({ id, group, title, text, fields, examples });

const DESTINATION: [string, string][] = [
  ['Destination Type', 'Station (a Station module), By Sequence (the next step of the entity\'s Sequence), Attribute (an attribute holding the station number) or Expression.'],
];

export const HELP_TOPICS: HelpTopic[] = [
  T('index', 'General', 'Getting Started', [
    'Build a model by dragging modules from the Project Bar onto the flowchart and connecting each exit (right) to the next module\'s entry (left). Double-click a module to edit it, or edit all modules of a type in the spreadsheet below the flowchart.',
    'Data modules (Entity, Queue, Resource, Variable, Schedule, …) are edited in the spreadsheet tabs. Resources and queues used in modules are added to them automatically.',
    'Run > Setup sets the replications, their length, the base time units and the random number seed. Go (F5) runs and animates replication 1; Fast-Forward skips the animation; the report opens at the end.',
    'Press F1 in a module dialog, or with one module selected, for help on that module. File > Examples opens models of the course booklet exercises.',
  ]),
  T('expressions', 'General', 'Expressions', [
    'Wherever a value can be an expression (delays of type Expression, Decide conditions, Assign values, Record values, Entities per Arrival, Batch Size, Hold conditions, the terminating condition and animation objects) the field is checked while you type: an error is shown in red under it.',
    'Right-click the field, or click "…", to open the Expression Builder. It lists distributions, math functions, logic, TNOW, entity values, and the model\'s attributes, variables, queues (NQ), resources (NR, MR), counters (NC), stations and sequences. Click an item to insert it at the cursor.',
    'Operators: + - * / ** (or ^); comparison == <> < <= > >= (also .EQ. .NE. .LT. .LE. .GT. .GE.); logic .AND. .OR. .NOT. A true comparison is 1, false is 0, so (People <= 50) can be used in arithmetic.',
    'Distributions: EXPO(Mean), NORM(Mean, StdDev), TRIA(Min, Mode, Max), UNIF(Min, Max), ERLA(ExpoMean, k), GAMM(Beta, Alpha), WEIB(Beta, Alpha), LOGN(LogMean, LogStd), BETA(Beta, Alpha), POIS(Mean), DISC(CumP1, Val1, …), CONT(CumP1, Val1, …). DISC and CONT take cumulative probabilities ending at 1.0, e.g. DISC(0.3, 2, 0.7, 3, 0.95, 4, 1.0, 5).',
  ], undefined, ['falafel-3.likearena', 'machane-yehuda.likearena']),
  T('run', 'General', 'Running and Reports', [
    'Replication Length can be Infinite: the replication ends when no events remain (e.g. Max Arrivals reached and every entity left) or when the terminating condition becomes true, e.g. NC(Regular Served) >= 300.',
    'Each replication uses its own random number stream from the seed, so the same seed gives the same results. The animation shows replication 1 and does not change the results.',
    'The Category Overview report gives, for every statistic, the average over replications, the 95% half width (with 2 or more replications) and the minimum and maximum replication averages. Choose "Category by Replication" in the report to see one replication. Export CSV writes the report.',
    'Check Model (F4) lists errors and warnings without running; click a line to select its module.',
  ], undefined, ['bank-1.likearena']),
  T('Submodel', 'General', 'Submodels', [
    'A Submodel groups modules under one shape, e.g. one per department of a factory. Select modules and choose Object > Submodel > Create from Selection (or right-click > Create Submodel from Selection). Submodels can contain submodels.',
    'Double-click a Submodel (or use the Navigate panel in the Project Bar) to show its contents; the path above the flowchart and Close Submodel return to the level above. New modules are placed on the level shown, and the run animation shows that level.',
    'Connections stay between the modules themselves: on a level, a connection to a module inside a submodel is drawn to the Submodel\'s shape, and one that leaves the level is drawn to a "To …" or "From …" marker (double-click it to show that module). '
    + 'To connect through a Submodel, drag a connection to or from its shape and choose the module inside in "Connect through a Submodel".',
    'Object > Submodel > Ungroup moves the contents back to the level above. Deleting or copying a Submodel deletes or copies its contents. Submodels only organise the flowchart: the simulation and the report are the same as without them.',
  ]),

  // ---- Basic Process ----
  T('Create', 'Basic Process', 'Create', ['Entities enter the model here.'], [
    ['Entity Type', 'Type of the entities created (Entity spreadsheet: picture, holding cost).'],
    ['Time Between Arrivals', 'Random (Expo) for a Poisson process, another distribution, a constant, an expression, or a Schedule (arrival rates per period).'],
    ['Entities per Arrival', 'Number or expression, e.g. DISC(0.3, 2, 0.7, 3, 0.95, 4, 1.0, 5) for a group of 2-5.'],
    ['Max Arrivals', 'Stops creating after this many arrivals ("Infinite" = no limit).'],
    ['First Creation', 'Time of the first arrival.'],
  ], ['bank-1.likearena', 'falafel-3.likearena']),
  T('Dispose', 'Basic Process', 'Dispose', ['Entities leave the model here.'], [
    ['Record Entity Statistics', 'Records the entity\'s time in the system (VA, NVA, wait, transfer, other, total) by entity type.'],
  ]),
  T('Process', 'Basic Process', 'Process', ['The main processing step: the entity waits in the module\'s queue (Name.Queue), seizes resources, is delayed and releases them.'], [
    ['Action', 'Delay (no resource), Seize Delay, Seize Delay Release, or Delay Release (releases what an earlier Seize Delay took).'],
    ['Priority', 'High(1) entities are served before Low(3) when several modules seize the same resource.'],
    ['Resources', 'Resources and quantities seized (Resource spreadsheet: capacity, schedule, costs, failures).'],
    ['Delay Type', 'Distribution of the processing time and its units.'],
    ['Allocation', 'Which time and cost category the delay counts as (Value Added, Non-Value Added, Transfer, Wait, Other).'],
  ], ['bank-1.likearena', 'cafeteria-1.likearena']),
  T('Decide', 'Basic Process', 'Decide', ['Sends each entity to one of several exits.'], [
    ['2-Way by Chance', 'Percent True goes to the True exit, the rest to False.'],
    ['2-Way by Condition', 'The True exit when the condition is true, e.g. NQ(Teller 1.Queue) < NQ(Teller 2.Queue).'],
    ['N-Way by Chance / Condition', 'One exit per row (percentages or conditions checked in order) and an Else exit.'],
  ], ['falafel-3.likearena', 'cafeteria-1.likearena', 'mumbai-1.likearena']),
  T('Batch', 'Basic Process', 'Batch', ['Collects entities into one batch entity.'], [
    ['Batch Size', 'Number (or expression) of entities per batch; they wait in Name.Queue until it is full.'],
    ['Type', 'Permanent (the members are gone) or Temporary (a later Separate splits them again).'],
    ['Rule', 'Any Entity, or By Attribute: only entities with the same attribute value form a batch.'],
    ['Save Criterion', 'Which members\' attributes the batch keeps (Last, First, Product).'],
  ], ['mumbai-1.likearena']),
  T('Separate', 'Basic Process', 'Separate', ['Duplicate Original makes copies of the entity (the original leaves by Original, the copies by Duplicate). Split Existing Batch returns the members of a temporary batch.'], [
    ['# of Duplicates', 'Number of copies (Duplicate Original).'],
    ['Member Attributes', 'Split Existing Batch: members keep their own values, or take those of the batch.'],
    ['% Cost to Members', 'Split Existing Batch: share of the batch\'s accumulated cost given to its members.'],
  ]),
  T('Assign', 'Basic Process', 'Assign', ['Changes attributes, variables, the entity type or the entity picture. The rows are applied in order.'], [
    ['Attribute', 'A value of this entity, e.g. Size = DISC(…). Read it in expressions by its name.'],
    ['Variable', 'A global value (Variable spreadsheet), e.g. Inventory = Inventory - 1; arrays as Bins(2).'],
    ['Entity Type', 'New entity type.'],
    ['Picture', 'New picture in the animation (e.g. Red Ball).'],
    ['Other', 'An attribute or variable element given by name, e.g. Table(2, 3).'],
  ], ['falafel-3.likearena', 'inventory-1.likearena', 'machane-yehuda.likearena']),
  T('Record', 'Basic Process', 'Record', ['Collects a statistic for the report.'], [
    ['Count', 'Adds Value (1, or an expression) to a counter; NC(counter) reads it.'],
    ['Time Interval', 'Records TNOW minus an attribute holding a time (e.g. the time since Assign t0 = TNOW).'],
    ['Time Between', 'Time between successive entities passing here.'],
    ['Expression', 'Records the value of an expression in a tally.'],
    ['Entity Statistics', 'Records the entity\'s time statistics as Dispose does, and lets it continue.'],
  ], ['bank-1.likearena', 'machane-yehuda.likearena']),

  // ---- Advanced Transfer ----
  T('Station', 'Advanced Transfer', 'Station', ['A place entities are sent to by Route, Transport or Convey; they continue from here.'], [
    ['Station Name', 'Name used as a destination (and in Distance, Segment and Sequence data).'],
  ]),
  T('Route', 'Advanced Transfer', 'Route', ['Moves the entity to a station in the route time, without a transporter.'],
    [['Route Time', 'Travel time (distribution).'], ...DESTINATION]),
  T('Request', 'Advanced Transfer', 'Request', ['Waits until a unit of the transporter is free and brings it (empty) to the entity\'s station.'], [
    ['Transporter Name', 'Transporter spreadsheet: units, velocity, initial station and its Distance set.'],
    ['Selection Rule', 'Which free unit is chosen: Cyclical, Random, Preferred Order, Smallest Distance or Largest Distance.'],
  ]),
  T('Transport', 'Advanced Transfer', 'Transport', ['Moves the entity with the transporter unit it requested; the time is distance / velocity.'],
    [['Transporter Name', 'The transporter requested earlier.'], ...DESTINATION]),
  T('Free', 'Advanced Transfer', 'Free', ['Releases the transporter unit; it stays at this station until requested again.']),
  T('Access', 'Advanced Transfer', 'Access', ['Waits for free cells on the conveyor at the entity\'s station and occupies them.'], [
    ['Conveyor Name', 'Conveyor spreadsheet: segments, velocity, cell size, Accumulating or Non-Accumulating.'],
    ['# of Cells', 'Cells the entity occupies (number or expression).'],
  ]),
  T('Convey', 'Advanced Transfer', 'Convey', ['Moves the entity on the conveyor to its destination.'],
    [['Conveyor Name', 'The conveyor accessed earlier.'], ...DESTINATION]),
  T('Exit', 'Advanced Transfer', 'Exit', ['Takes the entity off the conveyor and frees its cells.']),
  T('Start', 'Advanced Transfer', 'Start', ['Starts a stopped conveyor.']),
  T('Stop', 'Advanced Transfer', 'Stop', ['Stops the conveyor: entities on it stay where they are until Start.']),

  // ---- Advanced Process ----
  T('ReadWrite', 'Advanced Process', 'ReadWrite', ['Reads the next record (line) of a file into attributes and variables, in order. Station names in the file become station numbers.'], [
    ['Arena File Name', 'File spreadsheet: load a CSV from the computer; set the delimiter and what happens at the end of the file.'],
  ]),
  T('Hold', 'Advanced Process', 'Hold', ['Keeps entities in Name.Queue until they are released.'], [
    ['Wait for Signal', 'Released by a Signal module sending the same value (Limit = most released per signal).'],
    ['Scan for Condition', 'Released one at a time while the condition is true, e.g. Open == 1; it is checked after every event.'],
  ], ['machane-yehuda.likearena']),
  T('Signal', 'Advanced Process', 'Signal', ['Releases entities waiting in Hold modules for this signal value.'], [
    ['Signal Value', 'Value (expression) the Holds wait for.'],
    ['Limit', 'Most entities released from each Hold (empty = all).'],
  ]),
  T('Seize', 'Advanced Process', 'Seize', ['Waits in Name.Queue and seizes resources; release them later with Release.'], [
    ['Resources', 'Resources and quantities.'], ['Priority', 'High(1) first.'],
    ['Resource State', 'Optional: a state of the resources\' StateSet (e.g. Serving) shown and reported while they are seized; otherwise they are in the Busy state.'],
  ]),
  T('StateSet', 'Advanced Process', 'StateSet (resource states)', [
    'Names the states of a resource (Advanced Process > StateSet spreadsheet; the resource\'s StateSet Name column in the Resource spreadsheet). '
    + 'The animation shows the state under the module that seizes the resource, and the report (Frequencies — Resource States) gives the percent of '
    + 'time, the number of occurrences and the average time in each state. Resources without a StateSet are reported in Idle, Busy, Failed and Inactive.',
    'Example: Working = Busy, Waiting = Idle, Smoking Break = Inactive (a Capacity schedule at 0 during the break).',
  ], [
    ['State Name', 'The name shown and reported.'],
    ['AutoState or Failure', 'Idle, Busy, Failed or Inactive: the state used when the resource is in that automatic state. A Failure name: the state while that failure is active. Empty: a state set by a Seize module (Resource State).'],
  ]),
  T('Release', 'Advanced Process', 'Release', ['Releases resources seized earlier.']),
  T('Delay', 'Advanced Process', 'Delay', ['Delays the entity (no resource).'], [
    ['Delay Time', 'Distribution and units.'], ['Allocation', 'Time and cost category.'],
  ], ['machane-yehuda.likearena']),
  T('Match', 'Advanced Process', 'Match', ['Holds entities arriving at its entry points until one from each is present, then lets them continue together, each by its own exit.'], [
    ['Number to Match', '2 to 5 entry points.'],
    ['Type', 'Any Entities, or Based on Attribute (only entities with the same attribute value match).'],
  ]),

  // ---- Animate and Draw ----
  T('Clock', 'Animate and Draw', 'Clock', ['Shows the simulated time as a clock; Start Time is the clock time at time 0.']),
  T('Date', 'Animate and Draw', 'Date', ['Shows the simulated date and time from a start date.']),
  T('Variable', 'Animate and Draw', 'Variable (display)', ['Shows the value of an expression during the run, e.g. NQ(Process 1.Queue) or Inventory.']),
  T('Level', 'Animate and Draw', 'Level', ['A bar filled between Minimum and Maximum by the value of an expression.']),
  T('Plot', 'Animate and Draw', 'Plot', ['Draws expressions over simulated time.']),
  T('Histogram', 'Animate and Draw', 'Histogram', ['Shows how much of the time an expression spent in each cell between Minimum and Maximum.']),
  T('AnimQueue', 'Animate and Draw', 'Queue (animation)', ['Shows the entities waiting in a queue at another place on the canvas.']),
  T('AnimResource', 'Animate and Draw', 'Resource (animation)', ['Shows a resource\'s state: busy, idle, failed or inactive.']),
  T('Line', 'Animate and Draw', 'Line', ['Drawing: a line.']),
  T('Box', 'Animate and Draw', 'Box', ['Drawing: a rectangle.']),
  T('Ellipse', 'Animate and Draw', 'Ellipse', ['Drawing: an ellipse.']),
  T('Text', 'Animate and Draw', 'Text', ['Drawing: text on the canvas.']),
];

export const helpTopic = (id: string): HelpTopic => HELP_TOPICS.find(t => t.id === id) ?? HELP_TOPICS[0];

/** Help topic of an open dialog: its module, Run Setup -> running, otherwise the index. */
export function helpTopicForDialog(dialog: string | null): string {
  return dialog === 'RunSetup' ? 'run' : topicForModule(dialog);
}

/** Help topic for a module type (F1 in its dialog or with it selected); the index otherwise. */
export function topicForModule(type: ModuleType | string | null | undefined): string {
  return type && HELP_TOPICS.some(t => t.id === type) ? type : 'index';
}

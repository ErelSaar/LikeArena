# Arena Interface Architecture Reference

## Source
Rockwell Automation Arena User's Guide (publicly available academic PDF).
This document records observed behaviors and design patterns for LikeArena's
faithful reproduction. No proprietary code or branded assets are used.

## Application Layout

### Window Structure
Arena uses a classic MDI (Multiple Document Interface) Windows desktop application:
- Title bar with application name and model file name
- Menu bar (File, Edit, View, Tools, Arrange, Object, Run, Window, Help)
- Multiple toolbars below the menu bar
- Project Bar on the left (collapsible)
- Central modeling area (Flowchart View upper, Spreadsheet View lower)
- Status bar at the bottom

### Menu Structure
**File**: New, Open, Save, Save As, Close, Import, Export, Print, Exit
**Edit**: Undo, Redo, Cut, Copy, Paste, Duplicate, Select All, Find/Replace
**View**: Zoom In/Out, Fit, Grid, Snap, Layers, Toolbars, Status Bar, Project Bar
**Tools**: Options, Templates, Macros, Visual Basic Editor
**Arrange**: Align, Distribute, Group, Order (Bring to Front, Send to Back)
**Object**: Properties (opens module dialog)
**Run**: Setup, Go (F5), Fast Forward, Pause, Step, Stop, Reset
**Window**: Tile, Cascade, arrange open model windows
**Help**: Contents, Arena on the Web, About

### Toolbars
- Standard toolbar: New, Open, Save, Print, Cut, Copy, Paste, Undo, Redo
- Draw toolbar: Select, pan, zoom, shapes, text annotations
- Run toolbar: Run, Fast Forward, Pause, Stop, Reset, Step, Run Setup

### Project Bar (Left Panel)
Hierarchical panel with expand/collapse per template group:

**Basic Process** (flowchart modules — drag to canvas):
- Create (rectangle with rounded top-left, blue)
- Dispose (rectangle with stepped bottom-right, blue)
- Process (rectangle, blue)
- Decide (diamond, blue)
- Batch (hexagon/trapezoid, blue)
- Separate (reverse hexagon/trapezoid, blue)
- Assign (rectangle with parallelogram sides, blue)
- Record (pentagon/arrow-right shape, blue)

**Basic Process** (data modules — no canvas shape, edit in spreadsheet):
- Entity
- Queue
- Resource
- Variable
- Schedule
- Set

**Advanced Process** (flowchart modules):
- Seize, Delay, Release, Hold, Signal, Match, Pickup, Dropoff
- Search, Remove, Store, Unstore

**Advanced Transfer** (flowchart modules):
- Enter, Leave, Station, Route, Conveyor, Transporter modules

### Flowchart View (Canvas)
- White background with optional grid
- Modules are colored shapes with a label (name) below and type name inside or above
- Connection arrows between modules (directed)
- Modules have numbered connection points on edges
- Automatic routing of connectors (elbow/orthogonal style)
- Shapes have a small icon representing module type
- Selected modules show resize handles
- Multi-select with rubber-band selection
- Context menu on right-click

### Module Shapes (documented)
- **Create**: Rectangle with notched top-left corner (like a document)
- **Dispose**: Rectangle with notched bottom-right
- **Process**: Plain rectangle
- **Decide**: Diamond
- **Batch**: Trapezoid (wider at top)
- **Separate**: Inverted trapezoid
- **Assign**: Parallelogram
- **Record**: Pentagon pointing right

### Spreadsheet View (Bottom Panel)
- Resizable split between canvas and spreadsheet
- Tabs or dropdown to select data module category
- Columns correspond exactly to module configuration fields
- Row per module instance
- Clicking a row selects the corresponding module on canvas
- Inline editing in cells
- Required fields highlighted when empty

### Module Configuration Dialogs
Opened by double-clicking a module on canvas.
Arena-style: modal dialog with title = module type + name, fields organized
in sections, OK/Cancel/Help buttons.

**Create dialog fields**:
- Name (text)
- Entity Type (dropdown, from Entity data)
- Time Between Arrivals: Type (Constant/Random/Schedule/Expression), Value, Units
- Entities per Arrival (integer)
- Max Arrivals (integer or Infinite)
- First Creation (time value)

**Process dialog fields**:
- Name (text)
- Type (Standard/SubModel)
- Action (Delay / Seize Delay / Seize Delay Release / Delay Release)
- Priority (integer expression)
- Resources: list of (Resource Name, Quantity)
- Delay Type (Constant/Random/Expression/None)
- Units (time unit)
- Allocation (Value Added / Non-Value Added / Transfer / Wait / Other)
- Distribution parameters (depends on Delay Type)

**Decide dialog fields**:
- Name (text)
- Type (2-way by Chance / 2-way by Condition / N-way by Chance / N-way by Condition)
- Percent True (for 2-way by Chance, 0-100)
- Condition (expression for 2-way by Condition)
- Outputs list for N-way

**Batch dialog fields**:
- Name
- Type (Permanent / Temporary)
- Batch Size (expression)
- Rule (Any Entity / By Attribute)
- Attribute Name (if By Attribute)
- Save Criterion (Last / First / Product)
- Representative Entity Type

**Separate dialog fields**:
- Name
- Type (Split Existing Batch / Duplicate Original)
- # of Duplicates (for Duplicate)
- Member Attributes (Original/Specific)
- Percent Cost to Members (for Temporary batch)

**Assign dialog fields**:
- Name
- Assignments list: each row has Type (Attribute/Variable/Entity Type/Picture/Other) and Value (expression)

**Record dialog fields**:
- Name
- Type (Count / Time Interval / Time Between / Expression / Entity Statistics)
- Value/Attribute
- Counter Name / Tally Name
- Record into (Tally / Counter)

### Run Setup Dialog
- Project: Title, analyst, description
- Replication Parameters: Number of Replications, Replication Length, Time Units, Warm-up Period, Hours per Day
- Terminating / Non-terminating configuration
- Random Number Seeds

### Simulation Reports
- Category Report: Entity, Process, Queue, Resource, User Defined
- Each category: summary table with min/avg/max/half-width columns
- Tabular Crystal Reports-style layout
- Timestamps and replication info at top

## LikeArena Deviations from Arena
(Document any known differences here as they are discovered)

1. Canvas engine: React Flow (browser-based) instead of custom Win32 canvas.
2. No VBA macro support (browser environment).
3. No Crystal Reports integration; custom HTML/JSON reports instead.
4. SIMAN Blocks/Elements: tracked separately, not in initial scope.
5. No network-based multi-user sessions.
6. Model files are JSON (`.likearena`, format envelope with version + migration), not Arena `.doe`.
7. File > Save: Chrome/Edge write back to the same file on disk (File System Access API). Safari/Firefox have no such
   API, so Save downloads a new copy to the Downloads folder and Recent Files is not shown there.
8. Unsaved work is autosaved to the browser (IndexedDB) and offered for recovery on the next start; Arena has its own
   auto-save/backup (`.doe` backup) instead.
9. Cut/Copy/Paste use an in-app clipboard (modules cannot be pasted into another application or browser tab).
10. File > New is Ctrl+N on every platform: browsers reserve Cmd+N on macOS for a new window.
11. Canvas navigation follows browser conventions: scroll/trackpad pans, pinch or the zoom buttons zoom, drag on empty
    space draws a selection box, middle-button drag pans. On macOS, Backspace deletes like Delete.
12. Expressions use a safe Arena-syntax parser (no Python eval). Supported: arithmetic, ** / ^, comparisons
    (== <> != = .EQ. ...), .AND. .OR. .NOT., math functions (ABS SQRT EP LN LOG MN MX AINT ANINT AMOD MOD trig),
    distributions (EXPO NORM TRIA UNIF WEIB ERLA LOGN BETA GAMM POIS DISC CONT), TNOW, Entity.CreateTime,
    Entity.SerialNumber, NQ, NR, MR, NC, variables (scalar, 1-D, 2-D) and attributes. Aliases EXP/MIN/MAX/INT/ROUND
    are also accepted. Distribution stream arguments are accepted and ignored: each replication has one random
    stream derived from the Run Setup seed (numpy SeedSequence), so results are reproducible per seed.
13. LOGN(LogMean, LogStd) and the Process/Create LOGN fields take the mean and standard deviation of the lognormal
    itself (as Arena). BETA(Beta, Alpha), GAMM(Beta=scale, Alpha=shape), WEIB(Beta=scale, Alpha=shape).
14. A Process seizing several resources waits until all are available and seizes them together. When a resource is
    freed, the heads of all waiting queues compete by Process priority (High(1) first), then by waiting time.
15. Capacity schedules use Arena's "Ignore" rule (busy units finish before capacity drops); Wait/Preempt are not
    available. Arrival schedules give arrivals per hour (nonstationary Poisson), as Arena.
16. Queue ranking "Cyclical" is treated as FIFO (with a warning).
17. Batch: members leave WIP when batched and the representative enters WIP (it is not counted in Number In).
    A temporary batch's members re-enter WIP on Split. With Save Criterion Sum/Product numeric attributes are summed /
    multiplied; time attributes come from the last member.
18. Dispose with "Record Entity Statistics" off still counts Number Out but records no time statistics.
    Record type "Entity Statistics" records the entity's time statistics without disposing it.
19. N-Way Decide exits are named cond0, cond1, ... and else (2-Way: true / false).
20. Half Width is reported only with 2 or more replications ("(Insufficient)" otherwise); Arena additionally
    estimates it from batch means within one replication.
21. Histograms (Tally observations) and frequencies (time at each value of a variable with Report Statistics) are
    pooled over replications and shown in the report (Arena: Output Analyzer / Statistic module Frequency).
22. Replication Length "Infinite" (0) ends a replication when no events remain, or by the terminating condition.
23. Runs on the server are limited to 45 s and 20 million events per replication (Vercel function limit).
24. Variable initial values for arrays are given as a comma-separated list, filled row by row; missing elements are 0.
25. Editor rules as in Arena: one connection per exit point, no connection into Create or from a module to itself;
    a Process that seizes adds its resources and "<Process>.Queue" to the spreadsheets; new entity types in
    Create/Batch are added to the Entity spreadsheet. Renaming a Resource / Entity / Schedule / Variable row updates
    module fields that refer to it (names inside expressions are not rewritten).
26. Module names must be unique (case-insensitive); a dialog rejects a duplicate name.
27. Auto-Connect (Object menu, on by default) connects from the selected module's first free exit point.
28. Check Model (F4) lists errors and warnings with Find, like Arena's Errors/Warnings window.
29. Process "SubModel" type is not offered (sub-models are not supported). Run controls Pause/Step/Fast-Forward and
    the Advanced Process / Advanced Transfer palettes are hidden until implemented (phases D, E, F).
30. Advanced Transfer: stations are defined by Station modules (numbered in module order); station and sequence
    names can be used in expressions and files as their numbers. Route / Transport / Convey have no exit point —
    the entity continues at the destination Station module. Destinations: Station, By Sequence, Attribute or
    Expression (a station number). Sequence step assignments are written "name = value; ...".
31. Transporters are free-path only (no guided networks), all units start at one initial station, and empty and
    loaded moves take distance / velocity. Distances are symmetric unless both directions are given. Empty travel
    and the wait in the Request queue count as wait time; loaded travel as transfer time.
32. Conveyors are simulated cell by cell (one step = cell size / velocity). A non-accumulating conveyor stops while
    any entity on it is not conveying; an accumulating one only blocks entities behind a stopped entity. A line
    conveyor has positions 0..cells (both ends can be stations); a loop is a segment set ending at its start.
33. ReadWrite supports Read from File only. Files are uploaded into the model (CSV or whitespace separated, up to
    1 MB); end of file: Dispose (the entity leaves without being counted out), Rewind, Error or Ignore.
34. Not implemented: Enter / Leave / PickStation (use Station + Delay + Request/Access ... ), Allocate / Move /
    Halt / Activate, guided transporters, Write to File.
35. Hold: Wait for Signal and Scan for Condition (no Infinite Hold / Remove / Search). Scan conditions are re-checked
    after every entity step, resource release, schedule change and repair, releasing one waiting entity at a time.
    Signal Limit applies per Hold; the Hold's own Limit caps how many leave per signal.
36. Seize / Delay / Release modules behave like the matching Process actions; they have no Process statistics.
37. Match (2-5 entry points, Any Entities or Based on Attribute): the matched entities leave together, each by the
    exit with its entry's number.
38. Failures (Failure data module, attached to a Resource): Time (Up Time / Down Time) or Count (uses = releases).
    Rules Ignore and Wait; Preempt is not available. A failure takes all units of the resource down. The report adds
    "Fraction of Time Failed".
39. Animation replays replication 1 after the server has computed the run (results do not depend on the animation
    or its frame rate). Go animates, Step (F10) shows the next entity move (see 48), Fast-Forward skips to the end, Pause (Esc),
    End stops the run. Long runs are animated to the end in pages (see 53). Entities moving by Route / Transport /
    Convey travel from the Station they leave to the Station they go to (see 54); queues are drawn above modules, entities in service inside, resource states as coloured
    squares (busy / idle / failed / inactive) and Create / Dispose counters below. Entity pictures come from a fixed
    library of 20 pictures (Person, Man, Woman, balls, Box, Package, Report, pages, Envelope, Telephone, Truck,
    Airplane, Widget); Arena's picture editor (drawing your own pictures) is not supported.
40. While a run is animated the model is read-only (Arena: the model is in run mode until End).
41. Named Views (View > Named Views) store a canvas position with a one-character hot key in the model.
42. Toolbars: Standard (file, print, clipboard, undo, zoom, grid/snap, Find, Check Model), Run, Draw, Animate and
    Arrange. Animate / Draw objects are placed in the middle of the visible canvas (Arena: click on the canvas) and
    are stored with the flowchart; they have no entry or exit points and are ignored by the simulation logic.
43. Animate objects: Clock (start time, 24 h / 12 h), Date, Variable, Level, Plot (step lines over simulated time,
    whole run unless a time range is set), Histogram (share of time in each cell), Queue and Resource pictures.
    Expressions of Variable / Level / Plot / Histogram are evaluated by the server after every event of
    replication 1 and recorded when they change; they may use variables, NQ / NR / MR / NC,
    TNOW and constants, not entity attributes.
44. Draw objects: Line (horizontal / vertical / diagonal in its frame), Box, Ellipse, Text, with line, fill and text
    colours and resizing. Drawings are kept behind the modules unless brought to front.
45. Costing: Entity Holding Cost / Hour and Resource Busy / Hour, Idle / Hour and Per Use are applied. While an
    entity accumulates time (delay, queue wait, transfer ...) it accrues its holding cost plus the busy cost of every
    resource unit it holds, in the allocation of that time (VA, NVA, Wait, Transfer, Other); the per-use cost goes to
    the allocation of the seizing Process (Value Added for a Seize module). Costs are recorded when the time is added,
    so an activity still in progress at the end of the run is not in the allocated costs, while resource busy cost
    (from the time-average number busy) includes it. System Total Cost = entity holding cost + resource costs
    (busy + idle + usage). Duplicates and a temporary batch's members carry the costs as they carry the times
    (Arena's "Percent Cost to Duplicates" is not supported). Initial entity costs (Initial VA Cost ...) are not
    supported. Cost statistics are reported only when a cost rate is set.
46. Input Analyzer (Tools menu): fits EXPO, NORM, TRIA, UNIF, ERLA, GAMM, WEIB, LOGN, BETA (scaled to the histogram
    range) and POIS (integer data), ranked by square error, with chi-square and K-S p-values, and empirical CONT /
    DISC expressions. Lower-bounded distributions also try an offset at or just below the data minimum. Parameters
    are maximum likelihood estimates (Arena uses its own estimators, so the numbers can differ slightly); default
    number of intervals is about the square root of the number of values. Data are pasted or read from a text file.
47. Process Analyzer (Tools menu) runs inside LikeArena instead of a separate program, and its scenarios are saved in
    the model file (Arena: a .pan file). Controls are Fixed Capacity resource capacities, variable initial values and
    the number of replications; a scenario's program is this model or another model file attached to the scenario
    set (stored in it). Responses are any statistic of the Category Overview report, chosen after a first run.
    Scenarios run one after another (each within the server's 45 s limit) with the Run Setup seed, so they share
    random numbers. Cells show the average ± 95% half width; a goal (min / max) marks the best scenario and those
    whose paired-t interval of the difference from it contains 0. Two scenarios are compared with a paired-t
    interval (Welch's interval when their numbers of replications differ). Results are not saved.
48. Step (F10) shows one entity move: the next entity's events at the next event time (e.g. it is created, enters
    the queue and seizes), together with system events at that time. While paused, the modules of that move are
    outlined, the entity is ringed and the status bar describes it. Arena steps one SIMAN block at a time; Break
    points and the Debug bar (Watch, Calendar) are not supported.
49. Entity pictures: the Initial Picture of the entity type is set at Create (Arena Entity.Picture). Assign Picture
    accepts a picture name or "Picture.Name"; an unknown name gives a Check Model warning and is shown as a ball.
    Assigning a new Entity Type does not change the picture (as in Arena).
50. Expressions are checked while typing (Arena checks a field when it is left, or at Check Model): the dialog's
    unsaved values are sent to the server (POST /api/expression), which compiles the text with the same parser and
    names as Check Model. Without the server no message is shown; Check Model still checks before a run. The
    Expression Builder (right-click or "…") offers distributions, math functions, logic, TNOW, entity values,
    attributes, variables, NQ / NR / MR / NC and stations / sequences of the model. Arena's other categories
    (statistics functions such as DAVG / TAVG, transporter and conveyor variables, date functions) are not offered.
51. Category by Replication: the report shows one replication at a time, chosen in the report's list (Arena prints
    every replication in one report). Histograms are pooled over replications, so they are in the Category
    Overview only. Export CSV in this view writes every statistic of every replication.
52. Help (F1) is LikeArena's own short help: one topic per module (from the open dialog or the selected module),
    plus Getting Started, Expressions and Running and Reports. Arena's full help and its SMARTs example library are
    not included; File > Examples offers models of the Shenkar course booklet exercises instead.
53. Long runs: the run is computed on the server first (Arena animates while it simulates). /api/simulate returns
    the first 20,000 animation events of replication 1; while the animation plays, the next pages come from
    POST /api/events, which re-runs replication 1 with the same random numbers and stops as soon as the page is
    full, so the pages continue the log exactly. The next page is fetched before the loaded events run out; if it
    is late, the clock waits at the last loaded event ("Loading the animation…"). Events already shown are dropped
    from memory. Each page request has the server's 45 s limit, so a page more than about 10 million events into
    the run may fail; the animation then stops there (the results are complete). Fast-Forward with pages still to
    load ends the animation without fetching them, so the canvas shows the model without the final entities.
54. Movement paths: Arena's paths (Animate Transfer: Route, Segment, Distance) are drawn by the modeller with
    intermediate points. LikeArena draws them from the model data, as straight lines between Station modules
    (the first Station module of each station name): every Segment of a conveyor's segment set as a thick line,
    every pair of a transporter's Distance set as a dashed line. Route paths are not drawn. Conveyed entities follow
    the segments they pass (around a loop conveyor too); routed and transported entities move straight between the
    two Stations. Transporter units are shown as Truck pictures labelled with the transporter name and unit
    number: parked side by side at their station, moving empty to the requesting entity and moving loaded with it.
    A transporter whose stations have no Station module is not drawn. Conveyor cells and accumulation are not
    drawn; entities on a conveyor move at their own pace between the stations.
55. Resource states (StateSet): a StateSet links each state name to Idle, Busy, Failed or Inactive, to a Failure
    (the state while that failure is active) or to nothing (a state set by a Seize module's Resource State while
    the resource is seized). Arena's other autostates and the Assign of a resource state (STATE(...)) are not
    supported. The Frequencies report (percent of time, occurrences, average time per state, after the warm-up)
    is given for every resource: one without a StateSet is reported in Idle and Busy, plus Failed and Inactive
    when it can be in them. Arena reports Frequencies only for resources with a StateSet, or for the expressions
    of a Statistic module of type Frequency (not supported). A state left after no time is not an occurrence.
56. Submodels group modules under one shape on the flowchart (Object > Submodel, Navigate panel, the path above the
    flowchart). They only change what the canvas shows: connections stay between the modules themselves, so the
    model run is the same as without them. Arena connects a submodel through entry and exit points drawn inside
    it; LikeArena draws a connection that leaves a level as a "To ..." / "From ..." marker on that level and as a
    connection to the Submodel's shape on the level above. A connection drawn to or from a Submodel's shape opens
    "Connect through a Submodel", which asks which module inside is meant. The run animation shows the level shown;
    moves into or out of a submodel go to its shape. Named Views keep their level.

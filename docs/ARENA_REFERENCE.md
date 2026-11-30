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


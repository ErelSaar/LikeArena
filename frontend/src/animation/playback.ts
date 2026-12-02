import type { SimEvent } from '../store/runStore';

// ---------------------------------------------------------------------------
// Animation playback of the event log of replication 1.
//
// The simulation itself is already finished on the server; the animation only
// replays its events. State is a pure function of the events with time <= t,
// so what is shown never depends on the frame rate (CLAUDE.md rule 6), and
// Step / Fast-Forward simply move t.
//
// Long runs arrive in pages (POST /api/events): append() adds the next page
// while the animation plays, and while more pages are expected the clock
// cannot pass the last event loaded (it waits for the page).
// ---------------------------------------------------------------------------

export type EntityPhase = 'here' | 'queue' | 'busy' | 'delay' | 'travel';

export interface AnimEntity {
  id: string;
  type: string;
  module: string;
  phase: EntityPhase;
  since: number;
  /** Picture from the server (Initial Picture of its type, or Assign Picture); '' = not sent. */
  picture: string;
  /** For 'travel': from module, to module and time interval (interpolate positions); a conveyed entity follows its conveyor's segments. */
  travel?: { from: string; to: string; start: number; end: number; conveyor?: string };
}

export interface AnimResource {
  busy: number;
  capacity: number;
  failed: boolean;
  /** Named state of a resource with a StateSet, and its kind (idle / busy / failed / inactive / seize). */
  state?: string;
  stateKind?: string;
}

/** A transporter unit (Arena transporter picture): parked at a station or moving between two. */
export interface AnimVehicle {
  /** "Forklift#1" */
  key: string;
  transporter: string;
  unit: number;
  /** Station module where it is, or where it is going. */
  at: string;
  travel?: { from: string; to: string; start: number; end: number };
  /** Entity it carries (Transport), if any. */
  loaded?: string;
}

export interface AnimSnapshot {
  time: number;
  entities: AnimEntity[];
  /** Entities waiting (queue order) and in service, per module id. */
  queues: Record<string, string[]>;
  inService: Record<string, string[]>;
  created: Record<string, number>;
  disposed: Record<string, number>;
  resources: Record<string, AnimResource>;
  vehicles: AnimVehicle[];
  /** Values of Animate expressions: key "objectId:index" -> samples (time, value) up to now. */
  watch: Record<string, { t: number[]; v: number[] }>;
  /** Entity events applied by the last Step (or advance): highlighted while paused. */
  lastEvents: StepEvent[];
}

export interface StepEvent {
  entityId: string;
  moduleId: string;
  action: string;
  time: number;
}

export interface PlaybackOptions {
  /** Station name (lower case) -> Station module id, to place routed entities. */
  stationNodes: Record<string, string>;
  /** Initial capacity per resource name (Infinity for infinite, 0 for schedules). */
  resources: Record<string, number>;
}

const QUEUE_ACTIONS = new Set(['queue', 'batch_wait', 'hold', 'match_wait', 'request']);
const TRAVEL_ACTIONS = new Set(['route', 'transport', 'convey']);
const SERVICE_PHASES = new Set<EntityPhase>(['busy', 'delay']);

export class Playback {
  readonly endTime: number;
  /** More events will be appended (a later page of the event log). */
  more = false;
  private events: SimEvent[] = [];
  private readonly opts: PlaybackOptions;
  /** For each event: time of the same entity's next event (end of a travel or delay). */
  private nextTime: number[] = [];
  /** Entity -> index of its last loaded event (to fill in nextTime when a page is appended). */
  private lastIndex = new Map<string, number>();
  /** Travelling entities whose arrival is in a page not loaded yet. */
  private openTravel = new Set<string>();
  /** Events already shown and forgotten (pages); the playback can then no longer go back. */
  private dropped = 0;
  private index = 0;
  private time = 0;
  private entities = new Map<string, AnimEntity>();
  private queues = new Map<string, string[]>();
  private service = new Map<string, string[]>();
  private created: Record<string, number> = {};
  private disposed: Record<string, number> = {};
  private resources: Record<string, AnimResource> = {};
  private vehicles = new Map<string, AnimVehicle>();
  private watch: Record<string, { t: number[]; v: number[] }> = {};
  private pictures = new Map<string, string>();
  private lastEvents: StepEvent[] = [];

  constructor(events: SimEvent[], opts: PlaybackOptions, endTime?: number) {
    this.opts = opts;
    this.endTime = endTime ?? (events.length ? events[events.length - 1].time : 0);
    this.reset();
    this.append(events);
  }

  /** Adds the next page of the event log (events after those already loaded). */
  append(events: SimEvent[]): void {
    if (this.index > 0 && events.length > 0) {
      // forget the events already shown, so a long run does not fill the memory
      const k = this.index;
      this.events = this.events.slice(k);
      this.nextTime = this.nextTime.slice(k);
      for (const [id, j] of this.lastIndex) {
        if (j < k) this.lastIndex.delete(id);
        else this.lastIndex.set(id, j - k);
      }
      this.dropped += k;
      this.index = 0;
    }
    for (const ev of events) {
      const i = this.events.length;
      this.events.push(ev);
      this.nextTime.push(Infinity);
      const id = ev.entityId;
      if (!id) continue;
      const j = this.lastIndex.get(id);
      if (j !== undefined) this.nextTime[j] = ev.time;
      this.lastIndex.set(id, i);
      if (this.openTravel.delete(id)) {
        const e = this.entities.get(id);
        if (e?.travel) this.entities.set(id, { ...e, travel: { ...e.travel, end: ev.time } });
      }
    }
  }

  /** Number of loaded events not shown yet. */
  get pending(): number {
    return this.events.length - this.index;
  }

  /** Time of the last loaded event (the clock waits there while more pages are expected). */
  get loadedUntil(): number {
    return this.events.length ? this.events[this.events.length - 1].time : this.time;
  }

  /** The clock has reached the loaded events and waits for the next page. */
  get waitingForEvents(): boolean {
    return this.more && this.index >= this.events.length;
  }

  reset(): void {
    this.index = 0;
    this.time = 0;
    this.entities.clear();
    this.queues.clear();
    this.service.clear();
    this.created = {};
    this.disposed = {};
    this.resources = {};
    this.vehicles.clear();
    this.watch = {};
    this.pictures.clear();
    this.openTravel.clear();
    this.lastEvents = [];
    for (const [name, cap] of Object.entries(this.opts.resources)) {
      this.resources[name] = { busy: 0, capacity: cap, failed: false };
    }
  }

  get currentTime(): number {
    return this.time;
  }

  get finished(): boolean {
    return !this.more && this.index >= this.events.length && this.time >= this.endTime;
  }

  /** Time of the next event not yet shown, or null at the end. */
  nextEventTime(): number | null {
    return this.index < this.events.length ? this.events[this.index].time : null;
  }

  /** Applies all events up to and including time t (t only moves forward). */
  advanceTo(t: number): void {
    if (t < this.time) {
      if (this.dropped > 0) return;   // the start of a paged log is no longer kept
      this.reset();
    }
    if (this.more) t = Math.min(t, this.loadedUntil);
    const applied: StepEvent[] = [];
    while (this.index < this.events.length && this.events[this.index].time <= t) {
      this.applyAndNote(applied);
    }
    if (applied.length) this.lastEvents = applied.slice(-1);
    this.time = Math.min(Math.max(t, this.time), Math.max(this.endTime, t));
  }

  /**
   * Arena Step: shows the next entity's move — its events at the next event
   * time (with the system events at that time) — and stops there. Returns false at the end.
   */
  stepEvent(): boolean {
    if (this.index >= this.events.length) return false;
    const first = this.events[this.index];
    const applied: StepEvent[] = [];
    let entity = '';
    while (this.index < this.events.length) {
      const ev = this.events[this.index];
      if (ev.time !== first.time) break;
      if (ev.entityId) {
        if (entity && ev.entityId !== entity) break;
        entity = ev.entityId;
      }
      this.applyAndNote(applied);
    }
    this.lastEvents = applied;
    this.time = Math.max(this.time, first.time);
    return true;
  }

  private applyAndNote(applied: StepEvent[]): void {
    const ev = this.events[this.index];
    this.apply(this.index);
    this.index++;
    if (ev.entityId) applied.push({ entityId: ev.entityId, moduleId: ev.moduleId, action: ev.action, time: ev.time });
  }

  private detach(id: string): void {
    const e = this.entities.get(id);
    if (!e) return;
    const list = e.phase === 'queue' ? this.queues.get(e.module) : SERVICE_PHASES.has(e.phase) ? this.service.get(e.module) : undefined;
    if (list) {
      const k = list.indexOf(id);
      if (k >= 0) list.splice(k, 1);
    }
  }

  private place(id: string, type: string, module: string, phase: EntityPhase, time: number, travel?: AnimEntity['travel']): void {
    this.detach(id);
    this.entities.set(id, { id, type, module, phase, since: time, travel, picture: this.pictures.get(id) ?? '' });
    const map = phase === 'queue' ? this.queues : SERVICE_PHASES.has(phase) ? this.service : null;
    if (map) {
      if (!map.has(module)) map.set(module, []);
      map.get(module)!.push(id);
    }
  }

  private remove(id: string): void {
    this.detach(id);
    this.entities.delete(id);
  }

  private resourceDelta(list: unknown, sign: 1 | -1): void {
    if (!Array.isArray(list)) return;
    for (const item of list) {
      const [name, qty] = item as [string, number];
      const r = (this.resources[name] ??= { busy: 0, capacity: Infinity, failed: false });
      r.busy = Math.max(0, r.busy + sign * Number(qty));
    }
  }

  private apply(i: number): void {
    const ev = this.events[i];
    const data = (ev.data ?? {}) as Record<string, unknown>;
    if (ev.action === 'watch') {
      const key = String(data.key);
      const series = (this.watch[key] ??= { t: [], v: [] });
      series.t.push(ev.time);
      series.v.push(Number(data.v));
      return;
    }
    if (ev.action === 'vehicle') {
      const station = (v: unknown) => this.opts.stationNodes[String(v ?? '').toLowerCase()];
      const transporter = String(data.transporter ?? '');
      const unit = Number(data.unit ?? 1);
      const key = `${transporter}#${unit}`;
      const to = station(data.to);
      const from = station(data.frm) ?? to;
      if (!to) { this.vehicles.delete(key); return; }   // no Station module to draw it at
      const end = ev.time + Number(data.duration ?? 0);
      this.vehicles.set(key, {
        key, transporter, unit, at: to,
        travel: from && end > ev.time ? { from, to, start: ev.time, end } : undefined,
        loaded: typeof data.loaded === 'string' ? data.loaded : undefined,
      });
      return;
    }
    if (!ev.entityId) {
      const name = String(data.resource ?? '');
      const r = (this.resources[name] ??= { busy: 0, capacity: 0, failed: false });
      if (ev.action === 'capacity') r.capacity = Number(data.capacity);
      if (ev.action === 'fail') r.failed = true;
      if (ev.action === 'repair') r.failed = false;
      if (ev.action === 'state') {
        r.state = String(data.state ?? '');
        r.stateKind = String(data.kind ?? '');
      }
      return;
    }
    const id = ev.entityId;
    if (typeof data.picture === 'string') this.pictures.set(id, data.picture);
    const prev = this.entities.get(id);
    const type = typeof data.type === 'string' ? data.type : prev?.type ?? 'Entity';
    switch (ev.action) {
      case 'create':
        this.created[ev.moduleId] = (this.created[ev.moduleId] ?? 0) + 1;
        this.place(id, type, ev.moduleId, 'here', ev.time);
        return;
      case 'dispose':
        this.disposed[ev.moduleId] = (this.disposed[ev.moduleId] ?? 0) + 1;
        this.remove(id);
        this.pictures.delete(id);
        return;
      case 'batch':
        for (const m of (data.members as string[] | undefined) ?? []) this.remove(m);
        this.place(id, type, ev.moduleId, 'here', ev.time);
        return;
      case 'seize':
        this.resourceDelta(data.resources, 1);
        this.place(id, type, ev.moduleId, 'busy', ev.time);
        return;
      case 'release':
        this.resourceDelta(data.resources, -1);
        this.place(id, type, ev.moduleId, 'here', ev.time);
        return;
      case 'delay':
        this.place(id, type, ev.moduleId, 'delay', ev.time);
        return;
      case 'allocate':
        return;   // still waiting at the Request until it is transported
      default:
        break;
    }
    if (QUEUE_ACTIONS.has(ev.action)) {
      this.place(id, type, ev.moduleId, 'queue', ev.time);
      return;
    }
    if (TRAVEL_ACTIONS.has(ev.action)) {
      const to = this.opts.stationNodes[String(data.to ?? '').toLowerCase()];
      const from = this.opts.stationNodes[String(data.frm ?? '').toLowerCase()] ?? ev.moduleId;
      let end = Number.isFinite(this.nextTime[i]) ? this.nextTime[i]
        : data.duration !== undefined ? ev.time + Number(data.duration) : ev.time;
      if (!Number.isFinite(this.nextTime[i]) && data.duration === undefined && this.more) {
        end = Infinity;   // a conveyor: it arrives in a page not loaded yet
        this.openTravel.add(id);
      }
      if (to && end > ev.time) {
        const conveyor = typeof data.conveyor === 'string' ? data.conveyor : undefined;
        this.place(id, type, ev.moduleId, 'travel', ev.time, { from, to, start: ev.time, end, ...(conveyor ? { conveyor } : {}) });
        return;
      }
    }
    this.place(id, type, ev.moduleId, 'here', ev.time);
  }

  snapshot(): AnimSnapshot {
    const toRecord = (m: Map<string, string[]>) => Object.fromEntries([...m].filter(([, v]) => v.length).map(([k, v]) => [k, [...v]]));
    return {
      time: this.time,
      entities: [...this.entities.values()],
      queues: toRecord(this.queues),
      inService: toRecord(this.service),
      created: { ...this.created },
      disposed: { ...this.disposed },
      resources: Object.fromEntries(Object.entries(this.resources).map(([k, v]) => [k, { ...v }])),
      vehicles: [...this.vehicles.values()],
      // Series only grow, so sharing the arrays is safe; length is read at render time.
      watch: Object.fromEntries(Object.entries(this.watch).map(([k, s]) => [k, { t: s.t.slice(), v: s.v.slice() }])),
      lastEvents: [...this.lastEvents],
    };
  }
}

/** Interpolated progress (0..1) of a travelling entity or vehicle at time t. */
export function travelProgress(e: { travel?: { start: number; end: number } }, t: number): number {
  if (!e.travel) return 0;
  const { start, end } = e.travel;
  if (end <= start) return 1;
  return Math.min(1, Math.max(0, (t - start) / (end - start)));
}

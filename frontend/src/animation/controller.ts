import { Playback } from './playback';
import { useAnimStore } from './animStore';
import { useRunStore, type SimEvent } from '../store/runStore';
import { useModelStore } from '../store/modelStore';
import { useUIStore } from '../store/uiStore';
import type { ArenaModel } from '../modules/types';
import { stationNodeIds } from './paths';

// Drives the animation clock: simulated time advances by (real seconds x speed),
// so the picture depends only on simulated time, never on the frame rate.
//
// A long run's event log comes in pages: /api/simulate returns the first one,
// and the next ones are fetched from /api/events while the animation plays
// (PREFETCH events before the loaded ones run out). The clock waits at the last
// loaded event until the page arrives.

let playback: Playback | null = null;
let frame = 0;
let lastReal = 0;
let onFinished: (() => void) | null = null;

const PREFETCH = 8000;
/** The model that was run and the number of the first event of the next page (null: none). */
let paging: { model: ArenaModel; next: number | null } | null = null;
let fetching = false;
/** Bumped by load / stop, so a page that arrives afterwards is ignored. */
let generation = 0;
let waitingNoted = false;

async function fetchNextPage(): Promise<void> {
  if (!paging || paging.next === null || fetching) return;
  const gen = generation;
  const pb = playback;
  fetching = true;
  let failure: string | null = null;
  let page: { events: SimEvent[]; next: number | null } | null = null;
  try {
    const res = await fetch('/api/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: paging.model, start: paging.next }),
    });
    const body = await res.json().catch(() => null);
    if (res.ok && body && Array.isArray(body.events)) page = body;
    else failure = body?.detail?.message ?? `HTTP ${res.status}`;
  } catch {
    failure = 'the simulation server is not reachable';
  } finally {
    fetching = false;
  }
  if (gen !== generation || !pb || !paging) return;
  if (page) {
    pb.append(page.events);
    paging.next = page.next;
    pb.more = page.next !== null;
    if (page.next === null) useRunStore.setState({ eventsTruncated: false });   // the whole replication is animated
  } else {
    paging.next = null;
    pb.more = false;
    useUIStore.getState().setStatusMessage(`The animation stops at T = ${+pb.currentTime.toFixed(2)}: ${failure}. The results cover the whole run.`);
  }
  if (waitingNoted) {
    waitingNoted = false;
    if (page && useRunStore.getState().status === 'animating') useUIStore.getState().setStatusMessage('Animating replication 1…');
  }
}

/** Fetches the next page when the loaded events are about to run out. */
function prefetch(): void {
  if (playback?.more && playback.pending < PREFETCH) void fetchNextPage();
}

export function playbackOptions(model: ArenaModel) {
  const stationNodes = stationNodeIds(model);
  const resources: Record<string, number> = {};
  for (const r of model.dataModules.resources) {
    resources[r.name] = r.type === 'Infinite Capacity' ? Infinity : r.type === 'Based on Schedule' ? 0 : r.capacity;
  }
  return { stationNodes, resources };
}

function publish() {
  if (!playback) return;
  useAnimStore.getState().setSnapshot(playback.snapshot());
}

function cancelFrame() {
  if (frame) cancelAnimationFrame(frame);
  frame = 0;
}

function finish() {
  cancelFrame();
  publish();
  useRunStore.getState().setStatus('complete');
  const cb = onFinished;
  onFinished = null;
  cb?.();
}

function tick(now: number) {
  if (!playback) return;
  const dt = Math.min(0.25, (now - lastReal) / 1000);   // a background tab does not jump ahead
  lastReal = now;
  const target = Math.min(playback.endTime, playback.currentTime + dt * useRunStore.getState().speed);
  playback.advanceTo(target);
  prefetch();
  if (playback.waitingForEvents && !waitingNoted) {
    waitingNoted = true;
    useUIStore.getState().setStatusMessage('Loading the animation of the next part of the run…');
  }
  publish();
  if (!playback.more && target >= playback.endTime) { finish(); return; }
  frame = requestAnimationFrame(tick);
}

/**
 * Starts a new animation of the given event log. ``next``: number of the first event
 * of the next page when the log continues (POST /api/events with the same model).
 */
export function load(events: SimEvent[], model: ArenaModel, endTime: number, finished: () => void, next: number | null = null) {
  cancelFrame();
  generation++;
  fetching = false;
  waitingNoted = false;
  playback = new Playback(events, playbackOptions(model), endTime);
  playback.more = next !== null;
  paging = { model, next };
  onFinished = finished;
  publish();
}

export function play() {
  if (!playback) return;
  useRunStore.getState().setStatus('animating');
  cancelFrame();
  lastReal = performance.now();
  frame = requestAnimationFrame(tick);
}

export function pause() {
  cancelFrame();
  if (playback) useRunStore.getState().setStatus('paused');
}

const ACTION_TEXT: Record<string, string> = {
  create: 'created', dispose: 'disposed', queue: 'waits in queue', seize: 'seizes', delay: 'starts a delay',
  release: 'releases', enter: 'enters', assign: 'assigned', decide: 'decides', batch: 'batched', batch_wait: 'waits to batch',
  split: 'split', duplicate: 'duplicated', record: 'recorded', route: 'routes', transport: 'is transported',
  convey: 'is conveyed', request: 'requests a transporter', hold: 'held', signal: 'signals', station: 'arrives',
};

/** Status bar text for a step, e.g. "Step: e3 (Customer) seizes at Process 1 — t = 4.21". */
export function describeStep(snapshot: ReturnType<Playback['snapshot']>, model: ArenaModel): string {
  const last = snapshot.lastEvents[snapshot.lastEvents.length - 1];
  if (!last) return `Step: t = ${+snapshot.time.toFixed(4)}`;
  const mod = model.nodes.find(n => n.id === last.moduleId)?.config.name ?? '';
  const type = snapshot.entities.find(e => e.id === last.entityId)?.type;
  const what = ACTION_TEXT[last.action] ?? last.action.replace(/_/g, ' ');
  return `Step: entity ${last.entityId.replace(/^e/, '')}${type ? ` (${type})` : ''} ${what}${mod ? ` at ${mod}` : ''} — t = ${+last.time.toFixed(4)}`;
}

/** Shows the next entity move and pauses (Arena Step); the module and entity are highlighted. */
export async function step() {
  if (!playback) return;
  cancelFrame();
  const pb = playback;
  if (pb.waitingForEvents) {
    useUIStore.getState().setStatusMessage('Loading the animation of the next part of the run…');
    await fetchNextPage();
    if (pb !== playback) return;
  }
  prefetch();
  if (!pb.stepEvent()) { pb.advanceTo(pb.endTime); finish(); return; }
  publish();
  useRunStore.getState().setStatus('paused');
  const snap = useAnimStore.getState().snapshot;
  if (snap) useUIStore.getState().setStatusMessage(describeStep(snap, useModelStore.getState().model));
}

/** Skips the rest of the animation (Arena Fast-Forward). */
export function fastForward() {
  if (!playback) return;
  if (playback.more) {
    // The rest of the log is not loaded: rather than fetch every page, end the animation
    // (the results are already complete). The canvas shows the model without entities.
    generation++;
    playback.more = false;
    paging = null;
    cancelFrame();
    useAnimStore.getState().setSnapshot(null);
    useRunStore.setState({ eventsTruncated: false });
    useRunStore.getState().setStatus('complete');
    const cb = onFinished;
    onFinished = null;
    playback = null;
    cb?.();
    return;
  }
  playback.advanceTo(playback.endTime);
  finish();
}

/** Stops and removes the animation (Arena End). */
export function stop() {
  cancelFrame();
  generation++;
  paging = null;
  playback = null;
  onFinished = null;
  useAnimStore.getState().setSnapshot(null);
}

export const hasPlayback = () => playback !== null;
export const currentAnimTime = () => playback?.currentTime ?? 0;

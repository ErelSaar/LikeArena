import { Playback } from './playback';
import { useAnimStore } from './animStore';
import { useRunStore, type SimEvent } from '../store/runStore';
import type { ArenaModel, StationConfig } from '../modules/types';

// Drives the animation clock: simulated time advances by (real seconds x speed),
// so the picture depends only on simulated time, never on the frame rate.

let playback: Playback | null = null;
let frame = 0;
let lastReal = 0;
let onFinished: (() => void) | null = null;

export function playbackOptions(model: ArenaModel) {
  const stationNodes: Record<string, string> = {};
  for (const n of model.nodes) {
    if (n.type === 'Station') {
      const st = ((n.config as StationConfig).stationName || n.config.name).toLowerCase();
      stationNodes[st] ??= n.id;
    }
  }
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
  publish();
  if (target >= playback.endTime) { finish(); return; }
  frame = requestAnimationFrame(tick);
}

/** Starts a new animation of the given event log. */
export function load(events: SimEvent[], model: ArenaModel, endTime: number, finished: () => void) {
  cancelFrame();
  playback = new Playback(events, playbackOptions(model), endTime);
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

/** Advances to the next event time and pauses (Arena Step). */
export function step() {
  if (!playback) return;
  cancelFrame();
  const next = playback.nextEventTime();
  if (next === null) { playback.advanceTo(playback.endTime); finish(); return; }
  playback.advanceTo(next);
  publish();
  useRunStore.getState().setStatus('paused');
}

/** Skips the rest of the animation (Arena Fast-Forward). */
export function fastForward() {
  if (!playback) return;
  playback.advanceTo(playback.endTime);
  finish();
}

/** Stops and removes the animation (Arena End). */
export function stop() {
  cancelFrame();
  playback = null;
  onFinished = null;
  useAnimStore.getState().setSnapshot(null);
}

export const hasPlayback = () => playback !== null;
export const currentAnimTime = () => playback?.currentTime ?? 0;

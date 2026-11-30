import type { ArenaModel } from '../modules/types';
import { useModelStore } from '../store/modelStore';
import { useUIStore } from '../store/uiStore';
import { kvGet, kvSet, kvDelete } from './kvStore';
import { getCurrentHandle } from './fileAccess';

// ---------------------------------------------------------------------------
// Autosave / crash recovery and Recent Files, both kept in IndexedDB.
// ---------------------------------------------------------------------------

const AUTOSAVE_KEY = 'autosave';
const RECENT_KEY = 'recentFiles';
const MAX_RECENT = 5;
export const AUTOSAVE_DELAY_MS = 1000;

export interface AutosaveRecord {
  model: ArenaModel;
  fileName: string | null;
  handle: FileSystemFileHandle | null;
  savedAt: number;
}

interface RecentRecord {
  name: string;
  handle: FileSystemFileHandle;
  openedAt: number;
}

// --- Autosave ---------------------------------------------------------------

/**
 * Subscribes to the model store and keeps an autosave copy of any unsaved
 * work. When the document is clean (saved / new) the copy is removed.
 * Returns an unsubscribe function.
 */
export function startAutosave(): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const flush = () => {
    timer = null;
    const s = useModelStore.getState();
    if (s.isDirty) {
      const record: AutosaveRecord = { model: s.model, fileName: s.fileName, handle: getCurrentHandle(), savedAt: Date.now() };
      kvSet(AUTOSAVE_KEY, record).catch(() => {
        // Storing the handle can fail in unusual browsers; keep the model at least.
        kvSet(AUTOSAVE_KEY, { ...record, handle: null }).catch(() => undefined);
      });
    } else {
      kvDelete(AUTOSAVE_KEY);
    }
  };
  const unsubscribe = useModelStore.subscribe((s, prev) => {
    if (s.model === prev.model && s.isDirty === prev.isDirty && s.fileName === prev.fileName) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(flush, AUTOSAVE_DELAY_MS);
  });
  return () => {
    unsubscribe();
    if (timer) { clearTimeout(timer); flush(); }
  };
}

export function readAutosave(): Promise<AutosaveRecord | undefined> {
  return kvGet<AutosaveRecord>(AUTOSAVE_KEY);
}

export function clearAutosave(): Promise<void> {
  return kvDelete(AUTOSAVE_KEY);
}

// --- Recent files -------------------------------------------------------------

async function readRecent(): Promise<RecentRecord[]> {
  return (await kvGet<RecentRecord[]>(RECENT_KEY)) ?? [];
}

function publishRecent(list: RecentRecord[]) {
  useUIStore.getState().setRecentFiles(list.map(r => ({ name: r.name, openedAt: r.openedAt })));
}

export async function loadRecentFiles(): Promise<void> {
  publishRecent(await readRecent());
}

export async function addRecentFile(handle: FileSystemFileHandle): Promise<void> {
  const list = await readRecent();
  const kept: RecentRecord[] = [];
  for (const r of list) {
    let same = false;
    try { same = await r.handle.isSameEntry(handle); } catch { same = r.name === handle.name; }
    if (!same) kept.push(r);
  }
  const next = [{ name: handle.name, handle, openedAt: Date.now() }, ...kept].slice(0, MAX_RECENT);
  await kvSet(RECENT_KEY, next).catch(() => undefined);
  publishRecent(next);
}

export async function getRecentHandle(index: number): Promise<FileSystemFileHandle | null> {
  return (await readRecent())[index]?.handle ?? null;
}

export async function removeRecentFile(index: number): Promise<void> {
  const list = await readRecent();
  list.splice(index, 1);
  await kvSet(RECENT_KEY, list).catch(() => undefined);
  publishRecent(list);
}

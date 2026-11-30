import { ACCEPTED_EXTENSIONS, FILE_EXTENSION } from './modelFile';

// ---------------------------------------------------------------------------
// Local file access.
//
// Chrome / Edge: File System Access API. "Save" writes back to the same file
// on disk; the handle is remembered for the session (and in IndexedDB for
// Recent Files / recovery).
// Safari / Firefox: no such API, so Save downloads the file and Open uses a
// regular file chooser. That limitation is documented in ARENA_REFERENCE.md.
// ---------------------------------------------------------------------------

interface FilePickerAcceptType {
  description?: string;
  accept: Record<string, string[]>;
}

interface FsaWindow {
  showSaveFilePicker: (opts?: { suggestedName?: string; types?: FilePickerAcceptType[]; id?: string }) => Promise<FileSystemFileHandle>;
  showOpenFilePicker: (opts?: { types?: FilePickerAcceptType[]; multiple?: boolean; id?: string }) => Promise<FileSystemFileHandle[]>;
}

interface PermissionCapableHandle {
  queryPermission?: (d: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>;
  requestPermission?: (d: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>;
}

const PICKER_TYPES: FilePickerAcceptType[] = [
  { description: 'LikeArena model', accept: { 'application/json': ACCEPTED_EXTENSIONS } },
];
const PICKER_ID = 'likearena-models';

export function supportsFileSystemAccess(): boolean {
  return typeof window !== 'undefined'
    && typeof (window as unknown as Partial<FsaWindow>).showSaveFilePicker === 'function'
    && typeof (window as unknown as Partial<FsaWindow>).showOpenFilePicker === 'function';
}

function fsa(): FsaWindow {
  return window as unknown as FsaWindow;
}

function isAbort(e: unknown): boolean {
  return e instanceof DOMException && e.name === 'AbortError';
}

// The handle of the open document. Not kept in React state: it is not serialisable.
let currentHandle: FileSystemFileHandle | null = null;
export const getCurrentHandle = () => currentHandle;
export const setCurrentHandle = (h: FileSystemFileHandle | null) => { currentHandle = h; };

/** Ensures read/write permission on a handle (prompts if needed). */
export async function ensurePermission(handle: FileSystemFileHandle, mode: 'read' | 'readwrite'): Promise<boolean> {
  const h = handle as unknown as PermissionCapableHandle;
  if (!h.queryPermission || !h.requestPermission) return true;
  if ((await h.queryPermission({ mode })) === 'granted') return true;
  return (await h.requestPermission({ mode })) === 'granted';
}

/** Asks for a save location. Returns null if the user cancelled. */
export async function pickSaveHandle(suggestedName: string): Promise<FileSystemFileHandle | null> {
  try {
    return await fsa().showSaveFilePicker({ suggestedName, types: PICKER_TYPES, id: PICKER_ID });
  } catch (e) {
    if (isAbort(e)) return null;
    throw e;
  }
}

export async function writeToHandle(handle: FileSystemFileHandle, text: string): Promise<void> {
  if (!(await ensurePermission(handle, 'readwrite'))) {
    throw new Error(`Permission to write "${handle.name}" was denied.`);
  }
  const writable = await handle.createWritable();
  await writable.write(text);
  await writable.close();
}

/** Fallback save for browsers without the File System Access API. */
export function downloadText(fileName: string, text: string): void {
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName.endsWith(FILE_EXTENSION) || fileName.endsWith('.json') ? fileName : `${fileName}${FILE_EXTENSION}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoking immediately can cancel the download in Safari.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export interface OpenedFile {
  name: string;
  text: string;
  handle: FileSystemFileHandle | null;
}

/** Shows an open-file dialog. Returns null if the user cancelled. */
export async function pickOpenFile(): Promise<OpenedFile | null> {
  if (supportsFileSystemAccess()) {
    let handles: FileSystemFileHandle[];
    try {
      handles = await fsa().showOpenFilePicker({ types: PICKER_TYPES, multiple: false, id: PICKER_ID });
    } catch (e) {
      if (isAbort(e)) return null;
      throw e;
    }
    const handle = handles[0];
    const file = await handle.getFile();
    return { name: file.name, text: await file.text(), handle };
  }

  return new Promise<OpenedFile | null>((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = ACCEPTED_EXTENSIONS.join(',');
    input.style.display = 'none';
    document.body.appendChild(input);
    const done = () => input.remove();
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      done();
      if (!file) { resolve(null); return; }
      file.text().then(text => resolve({ name: file.name, text, handle: null }), reject);
    });
    input.addEventListener('cancel', () => { done(); resolve(null); });
    input.click();
  });
}

/** Reads a previously remembered handle (Recent Files). */
export async function readHandle(handle: FileSystemFileHandle): Promise<OpenedFile> {
  if (!(await ensurePermission(handle, 'read'))) {
    throw new Error(`Permission to read "${handle.name}" was denied.`);
  }
  const file = await handle.getFile();
  return { name: file.name, text: await file.text(), handle };
}

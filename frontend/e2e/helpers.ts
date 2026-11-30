import { expect, type Page } from '@playwright/test';

export const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';

/** Drops a module from the palette onto the canvas at canvas-relative (x, y). */
export async function dropModule(page: Page, type: string, x: number, y: number) {
  await page.evaluate(({ type, x, y }) => {
    const pane = document.querySelector('[data-testid=flowchart]')!;
    const r = pane.getBoundingClientRect();
    const dt = new DataTransfer();
    dt.setData('application/likarena-module', type);
    const init = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + x, clientY: r.top + y };
    pane.dispatchEvent(new DragEvent('dragover', init));
    pane.dispatchEvent(new DragEvent('drop', init));
  }, { type, x, y });
}

export const node = (page: Page, name: string) =>
  page.locator('.react-flow__node').filter({ hasText: name });

export async function moduleCount(page: Page): Promise<number> {
  return page.locator('.react-flow__node').count();
}

export async function expectStatusModules(page: Page, n: number) {
  await expect(page.getByText(new RegExp(`Modules: ${n} \\|`))).toBeVisible();
}

/** Opens a fresh app with clean IndexedDB (no recovery prompt). */
export async function openFreshApp(page: Page) {
  await page.goto('/');
  await page.evaluate(() => new Promise<void>(res => {
    const req = indexedDB.deleteDatabase('likearena');
    req.onsuccess = req.onerror = req.onblocked = () => res();
  }));
  await page.reload();
  await expect(page.getByTestId('flowchart')).toBeVisible();
}

/**
 * Replaces the File System Access API with an in-memory fake so Save / Open can
 * be exercised without native dialogs. Written files are kept in
 * window.__files; window.__pickerCalls counts save-dialog openings.
 */
export async function installFakeFileSystem(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    const files: Record<string, string> = {};
    w.__files = files;
    w.__pickerCalls = 0;
    w.__nextSaveName = 'Bank.likearena';
    w.__nextOpenName = 'Bank.likearena';
    const makeHandle = (name: string) => ({
      kind: 'file',
      name,
      queryPermission: async () => 'granted',
      requestPermission: async () => 'granted',
      isSameEntry: async (o: { name: string }) => o.name === name,
      getFile: async () => new File([files[name] ?? ''], name, { type: 'application/json' }),
      createWritable: async () => {
        let buf = '';
        return { write: async (t: string) => { buf += t; }, close: async () => { files[name] = buf; } };
      },
    });
    w.showSaveFilePicker = async () => {
      (w.__pickerCalls as number)++;
      return makeHandle(w.__nextSaveName as string);
    };
    w.showOpenFilePicker = async () => [makeHandle(w.__nextOpenName as string)];
  });
}

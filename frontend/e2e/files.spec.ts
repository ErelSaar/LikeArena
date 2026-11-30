import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { MOD, dropModule, node, moduleCount, openFreshApp, installFakeFileSystem } from './helpers';

test.describe('with the File System Access API (Chrome / Edge)', () => {
  test.beforeEach(async ({ page }) => {
    await installFakeFileSystem(page);
    await openFreshApp(page);
  });

  test('Save asks for a location once, then saves to the same file; Open restores it', async ({ page }) => {
    await dropModule(page, 'Create', 120, 120);
    await dropModule(page, 'Dispose', 400, 120);
    await expect(page.locator('body')).toContainText('Untitled Model *');

    await page.keyboard.press(`${MOD}+s`);
    await expect(page.getByText('Saved "Bank.likearena".')).toBeVisible();
    await expect(page.locator('body')).toContainText('LikeArena — Bank.likearena');
    await expect(page.locator('body')).not.toContainText('Bank.likearena *');

    await dropModule(page, 'Process', 260, 260);
    await expect(page.locator('body')).toContainText('Bank.likearena *');
    await page.keyboard.press(`${MOD}+s`);
    await expect(page.locator('body')).not.toContainText('Bank.likearena *');
    expect(await page.evaluate(() => (window as unknown as { __pickerCalls: number }).__pickerCalls)).toBe(1);

    const saved = JSON.parse(await page.evaluate(() => (window as unknown as { __files: Record<string, string> }).__files['Bank.likearena']));
    expect(saved.format).toBe('likearena');
    expect(saved.model.nodes).toHaveLength(3);

    // New model (clean, no prompt), then open the saved file again.
    await page.getByTitle('New (Ctrl+N)').click();
    expect(await moduleCount(page)).toBe(0);
    await page.getByTitle(/^Open/).click();
    await expect(node(page, 'Process 1')).toBeVisible();
    expect(await moduleCount(page)).toBe(3);
    await expect(page.getByText('Opened "Bank.likearena".')).toBeVisible();
  });

  test('Save As always asks for a new location', async ({ page }) => {
    await dropModule(page, 'Create', 120, 120);
    await page.keyboard.press(`${MOD}+s`);
    await page.evaluate(() => { (window as unknown as { __nextSaveName: string }).__nextSaveName = 'Copy.likearena'; });
    await page.keyboard.press(`${MOD}+Shift+s`);
    await expect(page.locator('body')).toContainText('LikeArena — Copy.likearena');
    expect(await page.evaluate(() => (window as unknown as { __pickerCalls: number }).__pickerCalls)).toBe(2);
  });

  test('New with unsaved changes asks Save / Don\'t Save / Cancel', async ({ page }) => {
    await dropModule(page, 'Create', 120, 120);
    await page.getByTitle('New (Ctrl+N)').click();
    const box = page.getByRole('alertdialog');
    await expect(box).toContainText('Save changes to "Untitled Model"?');
    await box.getByRole('button', { name: 'Cancel' }).click();
    expect(await moduleCount(page)).toBe(1);

    await page.getByTitle('New (Ctrl+N)').click();
    await page.getByRole('alertdialog').getByRole('button', { name: "Don't Save" }).click();
    expect(await moduleCount(page)).toBe(0);

    await dropModule(page, 'Dispose', 120, 120);
    await page.getByTitle('New (Ctrl+N)').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Save', exact: true }).click();
    await expect.poll(() => moduleCount(page)).toBe(0);
    const files = await page.evaluate(() => (window as unknown as { __files: Record<string, string> }).__files);
    expect(JSON.parse(files['Bank.likearena']).model.nodes[0].config.name).toBe('Dispose 1');
  });

  test('opening a broken file shows an error and keeps the current model', async ({ page }) => {
    await dropModule(page, 'Create', 120, 120);
    await page.keyboard.press(`${MOD}+s`);
    await page.evaluate(() => {
      const w = window as unknown as { __files: Record<string, string>; __nextOpenName: string };
      w.__files['broken.likearena'] = '{"nodes": [{"id": 1}], "edges": []}';
      w.__nextOpenName = 'broken.likearena';
    });
    await page.keyboard.press(`${MOD}+o`);
    await expect(page.getByRole('alertdialog')).toContainText('"broken.likearena" could not be opened');
    await page.getByRole('button', { name: 'OK' }).click();
    await expect(node(page, 'Create 1')).toBeVisible();
  });
});

test.describe('without the File System Access API (Safari / Firefox)', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      delete (window as unknown as Record<string, unknown>).showSaveFilePicker;
      delete (window as unknown as Record<string, unknown>).showOpenFilePicker;
    });
    await openFreshApp(page);
  });

  test('Save downloads a .likearena file that Open reads back', async ({ page }) => {
    await dropModule(page, 'Create', 120, 120);
    await dropModule(page, 'Process', 320, 120);
    const downloadPromise = page.waitForEvent('download');
    await page.keyboard.press(`${MOD}+s`);
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('Untitled Model.likearena');
    const path = await download.path();
    const text = await readFile(path, 'utf8');
    expect(JSON.parse(text).model.nodes).toHaveLength(2);
    await expect(page.locator('body')).not.toContainText('Untitled Model.likearena *');

    await page.getByTitle('New (Ctrl+N)').click();
    expect(await moduleCount(page)).toBe(0);
    const chooserPromise = page.waitForEvent('filechooser');
    await page.getByTitle(/^Open/).click();
    const chooser = await chooserPromise;
    await chooser.setFiles({ name: 'Untitled Model.likearena', mimeType: 'application/json', buffer: Buffer.from(text) });
    await expect(node(page, 'Process 1')).toBeVisible();
    expect(await moduleCount(page)).toBe(2);
  });
});

test('unsaved work survives a reload (autosave + recovery)', async ({ page }) => {
  await openFreshApp(page);
  await dropModule(page, 'Create', 120, 120);
  await dropModule(page, 'Dispose', 400, 120);
  await page.waitForTimeout(1500); // autosave delay
  page.on('dialog', d => d.accept()); // beforeunload
  await page.reload();
  const box = page.getByRole('alertdialog');
  await expect(box).toContainText('Do you want to recover them?');
  await box.getByRole('button', { name: 'Recover' }).click();
  expect(await moduleCount(page)).toBe(2);
  await expect(page.locator('body')).toContainText('Untitled Model *');
});

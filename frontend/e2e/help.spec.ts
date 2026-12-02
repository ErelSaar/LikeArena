import { test, expect } from '@playwright/test';
import { dropModule, node, openFreshApp } from './helpers';

test.beforeEach(async ({ page }) => {
  await openFreshApp(page);
});

test('File > Examples opens a booklet example as a new model', async ({ page }) => {
  await page.locator('.menu-item', { hasText: 'File' }).click();
  await page.getByText('Examples...', { exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Examples' });
  await expect(dialog.getByRole('option')).toHaveCount(6);
  await dialog.getByRole('option', { name: /Falafel — Task 3/ }).dblclick();
  await expect(dialog).toHaveCount(0);
  await expect(node(page, 'Has Room')).toBeVisible();
  await expect(page.getByText('Opened the example "Falafel — Task 3"')).toBeVisible();
  await expect(page.locator('.react-flow__node')).toHaveCount(9);
});

test('F1 shows help for the open module dialog; Escape closes only the help', async ({ page }) => {
  await dropModule(page, 'Process', 200, 120);
  await node(page, 'Process 1').dblclick();
  const dialog = page.getByRole('dialog', { name: 'Process: Process 1' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('F1');
  const help = page.getByRole('dialog', { name: 'Help — Process' });
  await expect(help.getByRole('heading', { name: 'Process' })).toBeVisible();
  await expect(help.getByText(/Delay Release \(releases what an earlier Seize Delay took\)/)).toBeVisible();
  await help.getByRole('button', { name: 'Expressions' }).click();
  await expect(page.getByRole('dialog', { name: 'Help — Expressions' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: /Help/ })).toHaveCount(0);
  await expect(dialog).toBeVisible();

  // The dialog's own Help button opens the same topic.
  await dialog.getByRole('button', { name: 'Help' }).click();
  await expect(page.getByRole('dialog', { name: 'Help — Process' })).toBeVisible();
});

test('F1 with a module selected, and an example linked from help', async ({ page }) => {
  await dropModule(page, 'Decide', 200, 120);
  await node(page, 'Decide 1').click();
  await page.keyboard.press('F1');
  const help = page.getByRole('dialog', { name: 'Help — Decide' });
  await expect(help).toBeVisible();
  await help.getByRole('button', { name: 'Mumbai Checkpoint — Task 1' }).click();
  // The flowchart was changed: Arena asks whether to save it first.
  await page.getByRole('alertdialog').getByRole('button', { name: "Don't Save" }).click();
  await expect(node(page, 'Fill Minibus')).toBeVisible();
});

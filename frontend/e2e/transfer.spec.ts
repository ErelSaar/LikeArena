import { test, expect } from '@playwright/test';
import { dropModule, node, openFreshApp } from './helpers';

test.beforeEach(async ({ page }) => {
  await openFreshApp(page);
});

test('Advanced Transfer palette: Station and Route; Route has no exit point', async ({ page }) => {
  await page.getByText('Advanced Transfer').click();
  await expect(page.getByTitle(/Drag to add a Station module/)).toBeVisible();
  await dropModule(page, 'Station', 100, 100);
  await page.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } });
  await dropModule(page, 'Route', 300, 100);
  await expect(node(page, 'Route 1').locator('.react-flow__handle.source')).toHaveCount(0);

  await node(page, 'Route 1').dblclick();
  const dialog = page.getByRole('dialog', { name: /Route: Route 1/ });
  await dialog.getByLabel('Station Name').fill('Station 1');
  await dialog.getByRole('button', { name: 'OK' }).click();
  await expect(node(page, 'Route 1')).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Route' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByLabel('Station Name Route 1')).toHaveValue('Station 1');
});

test('Transporter, Distance and File spreadsheets; a file is loaded from the computer', async ({ page }) => {
  await page.getByText('Advanced Transfer').click();
  await page.getByRole('button', { name: 'Distance', exact: true }).click();
  await page.getByRole('button', { name: '+ Add Row' }).click();
  await page.getByRole('button', { name: '0 rows…' }).click();
  await page.locator('.dialog').getByRole('button', { name: '+ Add Row' }).click();
  await page.getByLabel('Beginning Station 1').fill('A');
  await page.getByLabel('Ending Station 1').fill('B');
  await page.locator('.dialog').getByLabel('Distance 1', { exact: true }).fill('120');
  await page.getByRole('button', { name: 'OK' }).click();
  await expect(page.getByRole('button', { name: '1 row…' })).toBeVisible();

  await page.getByRole('tab', { name: 'Transporter' }).click();
  await page.getByRole('button', { name: '+ Add Row' }).click();
  await page.getByLabel('Distance Set 1').selectOption('Distance 1');
  await expect(page.getByLabel('Distance Set 1')).toHaveValue('Distance 1');

  await page.getByText('Advanced Process').click();
  await page.getByRole('button', { name: 'File', exact: true }).click();
  await page.getByRole('button', { name: '+ Add Row' }).click();
  await page.getByLabel('Load file for File 1').setInputFiles({
    name: 'orders.csv', mimeType: 'text/csv', buffer: Buffer.from('5,Cut\n3,Weld\n'),
  });
  await expect(page.getByText('orders.csv — 2 lines')).toBeVisible();
});

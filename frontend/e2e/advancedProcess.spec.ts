import { test, expect } from '@playwright/test';
import { dropModule, node, openFreshApp } from './helpers';

test.beforeEach(async ({ page }) => {
  await openFreshApp(page);
});

test('Match: two entry points; a connection can go into the second one', async ({ page }) => {
  await page.getByText('Advanced Process').click();
  await dropModule(page, 'Create', 80, 80);
  await page.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } });
  await dropModule(page, 'Match', 320, 120);
  const entries = node(page, 'Match 1').locator('.react-flow__handle.target');
  await expect(entries).toHaveCount(2);
  await node(page, 'Create 1').locator('.react-flow__handle.source').dragTo(entries.nth(1));
  await expect(page.locator('.react-flow__edge')).toHaveCount(1);
  await expect(node(page, 'Match 1').locator('.react-flow__handle.source')).toHaveCount(2);
});

test('Hold dialog shows the condition for Scan for Condition', async ({ page }) => {
  await dropModule(page, 'Hold', 200, 120);
  await node(page, 'Hold 1').dblclick();
  const dialog = page.getByRole('dialog', { name: /Hold: Hold 1/ });
  await expect(dialog.getByLabel('Wait for Value')).toBeVisible();
  await dialog.locator('select').first().selectOption('Scan for Condition');
  await dialog.getByLabel('Condition').fill('Open == 1');
  await dialog.getByRole('button', { name: 'OK' }).click();
  await expect(page.getByTestId('Hold-0-condition')).toHaveText('Open == 1');
});

test('Failure spreadsheet and resource failures', async ({ page }) => {
  await page.getByText('Advanced Process').click();
  await page.getByRole('button', { name: 'Failure', exact: true }).click();
  await page.getByRole('button', { name: '+ Add Row' }).click();
  await expect(page.getByTestId('failures-0-upTime')).toHaveText('EXPO(60)');
  await page.getByRole('tab', { name: 'Resource' }).click();
  await page.getByRole('button', { name: '0 rows…' }).click();
  await page.locator('.dialog').getByRole('button', { name: '+ Add Row' }).click();
  await page.getByLabel('Failure Name 1').fill('Failure 1');
  await page.getByLabel('Failure Rule 1').selectOption('Wait');
  await page.getByRole('button', { name: 'OK' }).click();
  await expect(page.getByRole('button', { name: '1 row…' })).toBeVisible();
});

test('StateSet spreadsheet: named states, linked to a resource', async ({ page }) => {
  await page.getByText('Advanced Process').click();
  await page.getByRole('button', { name: 'StateSet', exact: true }).click();
  await page.getByRole('button', { name: '+ Add Row' }).click();
  await page.getByRole('button', { name: '0 rows…' }).click();
  const list = page.locator('.dialog');
  await list.getByRole('button', { name: '+ Add Row' }).click();
  await page.getByLabel('State Name 1').fill('Smoking Break');
  await page.getByLabel('AutoState or Failure 1').selectOption('Inactive');
  await page.getByRole('button', { name: 'OK' }).click();
  await expect(page.getByRole('button', { name: '1 row…' })).toBeVisible();
  await page.getByRole('tab', { name: 'Resource' }).click();
  await page.getByRole('button', { name: '+ Add Row' }).click();
  await page.getByLabel('StateSet Name 1').selectOption('StateSet 1');
  await expect(page.getByLabel('StateSet Name 1')).toHaveValue('StateSet 1');
});

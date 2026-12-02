import { test, expect } from '@playwright/test';
import { MOD, dropModule, node, moduleCount, openFreshApp } from './helpers';

test.beforeEach(async ({ page }) => {
  await openFreshApp(page);
});

const handle = (page: import('@playwright/test').Page, name: string, id: string) =>
  node(page, name).locator(`.react-flow__handle[data-handleid="${id}"]`);

test('Auto-Connect: dropping a module while one is selected connects them', async ({ page }) => {
  await dropModule(page, 'Create', 100, 100);          // stays selected after the drop
  await dropModule(page, 'Process', 300, 100);
  await dropModule(page, 'Dispose', 500, 100);
  await expect(page.locator('.react-flow__edge')).toHaveCount(2);
  await expect(page.getByText('Added Dispose 1 (auto-connected)')).toBeVisible();
  // Turning it off in the Object menu stops it.
  await page.locator('.menu-item', { hasText: 'Object' }).click();
  await page.getByRole('menuitem', { name: /Auto-Connect/ }).click();
  await node(page, 'Dispose 1').click();
  await dropModule(page, 'Process', 300, 300);
  await expect(page.locator('.react-flow__edge')).toHaveCount(2);
});

test('an exit point accepts only one connection', async ({ page }) => {
  await dropModule(page, 'Create', 100, 100);
  await page.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } });
  await dropModule(page, 'Dispose', 400, 60);
  await page.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } });
  await dropModule(page, 'Dispose', 400, 220);
  await handle(page, 'Create 1', 'out').dragTo(handle(page, 'Dispose 1', 'in'));
  await expect(page.locator('.react-flow__edge')).toHaveCount(1);
  await handle(page, 'Create 1', 'out').dragTo(handle(page, 'Dispose 2', 'in'));
  await expect(page.locator('.react-flow__edge')).toHaveCount(1);
});

test('N-Way Decide shows one exit per condition plus Else', async ({ page }) => {
  await dropModule(page, 'Decide', 200, 150);
  await node(page, 'Decide 1').dblclick();
  await page.locator('.dialog select').first().selectOption('N-Way by Chance');
  await page.getByRole('button', { name: '+ Add Output' }).click();
  await page.getByRole('button', { name: 'OK' }).click();
  for (const id of ['cond0', 'cond1', 'else']) await expect(handle(page, 'Decide 1', id)).toHaveCount(1);
  await expect(handle(page, 'Decide 1', 'true')).toHaveCount(0);
});

test('a duplicate module name is rejected and the dialog stays open', async ({ page }) => {
  await dropModule(page, 'Process', 150, 100);
  await dropModule(page, 'Process', 350, 100);
  await node(page, 'Process 2').dblclick();
  await page.locator('.dialog .field-input').first().fill('Process 1');
  await page.getByRole('button', { name: 'OK' }).click();
  await expect(page.getByRole('alertdialog', { name: 'Invalid Entry' })).toContainText('already used');
  await page.getByRole('alertdialog').getByRole('button', { name: 'OK' }).click();
  await expect(page.getByRole('dialog').first()).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(node(page, 'Process 2')).toBeVisible();
});

test('dialog numbers can be typed freely (decimals)', async ({ page }) => {
  await dropModule(page, 'Process', 150, 100);
  await node(page, 'Process 1').dblclick();
  const mean = page.locator('.dialog .field-row', { hasText: 'Mean' }).locator('input');
  await mean.fill('');
  await mean.pressSequentially('0.75');
  await expect(mean).toHaveValue('0.75');
  await page.getByRole('button', { name: 'OK' }).click();
  await page.getByRole('tab', { name: 'Process' }).click();
  await expect(page.getByTestId('Process-0-delay')).toHaveText('EXPO(0.75)');
});

test('module spreadsheet: edit a distribution cell, undo, and new resources appear', async ({ page }) => {
  await dropModule(page, 'Process', 150, 100);
  await expect(page.getByRole('tab', { name: 'Process' })).toHaveAttribute('aria-selected', 'true');
  await page.getByTestId('Process-0-delay').click();
  await page.getByTestId('Process-0-delay-input').fill('TRIA(1, 2, 4)');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('Process-0-delay')).toHaveText('TRIA(1, 2, 4)');
  await page.keyboard.press(`${MOD}+z`);
  await expect(page.getByTestId('Process-0-delay')).toHaveText('EXPO(5)');

  await page.getByTestId('Process-0-name').click();
  await page.getByTestId('Process-0-name-input').fill('Teller');
  await page.keyboard.press('Enter');
  await page.getByRole('tab', { name: 'Queue' }).click();
  await expect(page.getByTestId('queues-1-name')).toHaveText('Teller.Queue');

  await page.getByRole('tab', { name: 'Resource' }).click();
  await page.getByTestId('resources-0-name').click();
  await page.getByTestId('resources-0-name-input').fill('Clerk');
  await page.keyboard.press('Enter');
  await node(page, 'Teller').click();
  await expect(page.getByRole('button', { name: /Clerk \(1\)/ })).toBeVisible();
});

test('Check Model (F4) lists problems; Find shows the module', async ({ page }) => {
  await dropModule(page, 'Create', 100, 100);
  const createId = await node(page, 'Create 1').getAttribute('data-id');
  await page.route('**/api/validate', route => route.fulfill({ json: {
    valid: false, errors: [{ message: "'Create 1': exit is not connected.", moduleId: createId, severity: 'error' }],
    warnings: [{ message: 'A warning', moduleId: null, severity: 'warning' }],
  } }));
  await page.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('F4');
  const box = page.getByRole('dialog', { name: 'Errors/Warnings' });
  await expect(box).toContainText('1 error, 1 warning.');
  await box.getByRole('button', { name: 'Find' }).click();
  await expect(node(page, 'Create 1')).toHaveClass(/selected/);

  await page.unroute('**/api/validate');
  await page.route('**/api/validate', route => route.fulfill({ json: { valid: true, errors: [], warnings: [] } }));
  await page.keyboard.press('F4');
  await expect(page.getByRole('alertdialog')).toContainText('No errors or warnings in model.');
});

test('Arrange > Align Top lines up the selection', async ({ page }) => {
  await dropModule(page, 'Process', 100, 80);
  await page.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } });
  await dropModule(page, 'Process', 320, 220);
  await node(page, 'Process 1').click();
  await node(page, 'Process 2').click({ modifiers: ['Shift'] });
  await page.locator('.menu-item', { hasText: 'Arrange' }).click();
  await page.getByRole('menuitem', { name: 'Align Top' }).click();
  const a = await node(page, 'Process 1').boundingBox();
  const b = await node(page, 'Process 2').boundingBox();
  expect(Math.round(a!.y)).toBe(Math.round(b!.y));
  expect(await moduleCount(page)).toBe(2);
});

test('Project Bar data modules open their spreadsheet', async ({ page }) => {
  await page.getByText('Basic Process Data').click();
  await page.locator('.module-palette-item', { hasText: 'Variable' }).click();
  await expect(page.getByRole('tab', { name: 'Variable' })).toHaveAttribute('aria-selected', 'true');
});

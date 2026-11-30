import { test, expect } from '@playwright/test';
import { MOD, dropModule, node, moduleCount, openFreshApp } from './helpers';

test.beforeEach(async ({ page }) => {
  await openFreshApp(page);
});

test('modules land where they are dropped and get unique names', async ({ page }) => {
  await dropModule(page, 'Create', 120, 120);
  await dropModule(page, 'Process', 320, 120);
  await dropModule(page, 'Process', 320, 260);
  await expect(node(page, 'Create 1')).toBeVisible();
  await expect(node(page, 'Process 1')).toBeVisible();
  await expect(node(page, 'Process 2')).toBeVisible();

  const pane = await page.getByTestId('flowchart').boundingBox();
  const box = await node(page, 'Process 2').boundingBox();
  // Drop point (320, 260) is inside the module, snapped to the 20px grid.
  expect(box!.x - pane!.x).toBeLessThanOrEqual(330);
  expect(box!.x + box!.width - pane!.x).toBeGreaterThanOrEqual(310);
  expect(box!.y - pane!.y).toBeLessThanOrEqual(270);
});

test('click selects; Backspace deletes; Cmd+Z restores; Cmd+Shift+Z redoes', async ({ page }) => {
  await dropModule(page, 'Create', 120, 120);
  await dropModule(page, 'Dispose', 400, 120);
  await node(page, 'Create 1').click();
  await expect(node(page, 'Create 1')).toHaveClass(/selected/);

  await page.keyboard.press('Backspace');
  await expect(node(page, 'Create 1')).toHaveCount(0);
  await expect(page.getByText('Delete 1 module')).toBeVisible();

  await page.keyboard.press(`${MOD}+z`);
  await expect(node(page, 'Create 1')).toHaveCount(1);

  await page.keyboard.press(`${MOD}+Shift+z`);
  await expect(node(page, 'Create 1')).toHaveCount(0);
});

test('Delete key, shift multi-select, and one undo step for a multi delete', async ({ page }) => {
  await dropModule(page, 'Create', 120, 120);
  await dropModule(page, 'Process', 320, 120);
  await dropModule(page, 'Dispose', 520, 120);
  await node(page, 'Create 1').click();
  await node(page, 'Process 1').click({ modifiers: ['Shift'] });
  await expect(page.locator('.react-flow__node.selected')).toHaveCount(2);
  await page.keyboard.press('Delete');
  expect(await moduleCount(page)).toBe(1);
  await page.keyboard.press(`${MOD}+z`);
  expect(await moduleCount(page)).toBe(3);
});

test('connections can be selected and deleted', async ({ page }) => {
  await dropModule(page, 'Create', 120, 120);
  await dropModule(page, 'Dispose', 420, 120);
  await node(page, 'Create 1').locator('.react-flow__handle.source').dragTo(node(page, 'Dispose 1').locator('.react-flow__handle.target'));
  await expect(page.locator('.react-flow__edge')).toHaveCount(1);
  await page.locator('.react-flow__edge').click({ force: true });
  await expect(page.locator('.react-flow__edge.selected')).toHaveCount(1);
  await page.keyboard.press('Backspace');
  await expect(page.locator('.react-flow__edge')).toHaveCount(0);
  expect(await moduleCount(page)).toBe(2);
});

test('Edit menu shows what Undo will undo, and Delete works from the menu', async ({ page }) => {
  await dropModule(page, 'Process', 200, 120);
  await node(page, 'Process 1').click();
  await page.locator('.menu-item', { hasText: 'Edit' }).click();
  await expect(page.getByRole('menuitem', { name: /Undo Add Process 1/ })).toBeVisible();
  await page.getByRole('menuitem', { name: /^Delete/ }).click();
  expect(await moduleCount(page)).toBe(0);
  // A single undo brings it back (previously the menu recorded two steps).
  await page.keyboard.press(`${MOD}+z`);
  expect(await moduleCount(page)).toBe(1);
});

test('dragging a module is one undo step', async ({ page }) => {
  await dropModule(page, 'Process', 200, 120);
  const before = await node(page, 'Process 1').boundingBox();
  await node(page, 'Process 1').hover();
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(before!.x + 50 + i * 20, before!.y + 30 + i * 10);
  await page.mouse.up();
  const after = await node(page, 'Process 1').boundingBox();
  expect(after!.x).toBeGreaterThan(before!.x + 100);
  await page.keyboard.press(`${MOD}+z`);
  const undone = await node(page, 'Process 1').boundingBox();
  expect(Math.round(undone!.x)).toBe(Math.round(before!.x));
  expect(await moduleCount(page)).toBe(1); // the Add was not undone too
});

test('right-click menu: duplicate, then delete', async ({ page }) => {
  await dropModule(page, 'Process', 200, 120);
  await node(page, 'Process 1').click({ button: 'right' });
  await page.getByRole('menuitem', { name: /Duplicate/ }).click();
  await expect(node(page, 'Process 2')).toBeVisible();
  await node(page, 'Process 2').click({ button: 'right' });
  await page.getByRole('menuitem', { name: /^Delete/ }).click();
  await expect(node(page, 'Process 2')).toHaveCount(0);
});

test('copy / paste with keyboard', async ({ page }) => {
  await dropModule(page, 'Assign', 200, 120);
  await node(page, 'Assign 1').click();
  await page.keyboard.press(`${MOD}+c`);
  await page.keyboard.press(`${MOD}+v`);
  await expect(node(page, 'Assign 2')).toBeVisible();
});

test('typing Backspace in a dialog field edits the text, not the model', async ({ page }) => {
  await dropModule(page, 'Process', 200, 120);
  await node(page, 'Process 1').dblclick();
  const nameField = page.locator('.dialog .field-input').first();
  await nameField.click();
  await nameField.press('End');
  await nameField.press('Backspace');
  await expect(nameField).toHaveValue('Process ');
  await nameField.fill('Teller');
  await page.getByRole('button', { name: 'OK' }).click();
  await expect(node(page, 'Teller')).toBeVisible();
  await page.keyboard.press(`${MOD}+z`);
  await expect(node(page, 'Process 1')).toBeVisible();
});

test('spreadsheet: validated edit, undo, delete row with reference warning', async ({ page }) => {
  await dropModule(page, 'Process', 200, 120);
  await page.getByRole('tab', { name: 'Resource' }).click();

  await page.getByTestId('resources-0-capacity').click();
  await page.getByTestId('resources-0-capacity-input').fill('abc');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Capacity must be a whole number ≥ 1.')).toBeVisible();
  await expect(page.getByTestId('resources-0-capacity')).toHaveText('1');

  await page.getByTestId('resources-0-capacity').click();
  await page.getByTestId('resources-0-capacity-input').fill('3');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('resources-0-capacity')).toHaveText('3');
  await page.keyboard.press(`${MOD}+z`);
  await expect(page.getByTestId('resources-0-capacity')).toHaveText('1');

  await page.getByRole('button', { name: 'Delete Resource 1' }).click();
  await expect(page.getByRole('alertdialog')).toContainText('Process module "Process 1"');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByTestId('resources-0-name')).toHaveText('Resource 1');
  await page.getByRole('button', { name: 'Delete Resource 1' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('No resource rows.')).toBeVisible();
  // Deleting a row does not touch the canvas selection.
  expect(await moduleCount(page)).toBe(1);
});

test('spreadsheet: add rows with unique names and edit a schedule', async ({ page }) => {
  await page.getByRole('tab', { name: 'Schedule' }).click();
  await page.getByRole('button', { name: '+ Add Row' }).click();
  await page.getByRole('button', { name: '+ Add Row' }).click();
  await expect(page.getByTestId('schedules-1-name')).toHaveText('Schedule 2');
  await page.getByRole('button', { name: '0 rows…' }).first().click();
  await page.locator('.dialog').getByRole('button', { name: '+ Add Row' }).click();
  await page.getByLabel('Value 1').fill('2');
  await page.getByLabel('Duration 1').fill('8');
  await page.getByRole('button', { name: 'OK' }).click();
  await expect(page.getByRole('button', { name: '1 row…' })).toBeVisible();
});

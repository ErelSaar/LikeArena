import { test, expect, type Page } from '@playwright/test';
import { dropModule, node, openFreshApp } from './helpers';

test.beforeEach(async ({ page }) => {
  await openFreshApp(page);
});

const handle = (page: Page, name: string, id: string) =>
  node(page, name).locator(`.react-flow__handle[data-handleid="${id}"]`);

async function objectMenu(page: Page, item: string) {
  await page.locator('.menu-item', { hasText: 'Object' }).click();
  await page.getByRole('menuitem', { name: item }).click();
}

test('Submodel: create from the selection, open, To / From markers, close', async ({ page }) => {
  await dropModule(page, 'Create', 100, 100);
  await dropModule(page, 'Process', 300, 100);
  await dropModule(page, 'Dispose', 500, 100);                 // auto-connected
  await node(page, 'Process 1').click();
  await objectMenu(page, 'Submodel: Create from Selection');
  await expect(node(page, 'Submodel 1')).toContainText('1 module');
  await expect(node(page, 'Process 1')).toHaveCount(0);
  await expect(page.locator('.react-flow__edge')).toHaveCount(2);  // Create → Submodel → Dispose

  await node(page, 'Submodel 1').dblclick();
  const path = page.getByTestId('submodel-path');
  await expect(path).toContainText('Top-Level › Submodel 1');
  await expect(node(page, 'Process 1')).toBeVisible();
  await expect(page.getByTestId('submodel-port-from')).toContainText('From Create 1 (Top-Level)');
  await expect(page.getByTestId('submodel-port-to')).toContainText('To Dispose 1 (Top-Level)');
  await page.getByText('Navigate').first().click();         // the Project Bar panel
  await expect(page.getByRole('treeitem', { name: /Submodel 1/ })).toHaveAttribute('aria-selected', 'true');

  // a marker leads to its module
  await page.getByTestId('submodel-port-to').dblclick();
  await expect(path).toHaveCount(0);
  await expect(node(page, 'Dispose 1')).toHaveClass(/selected/);

  // the Navigate panel opens a level; Close Submodel returns
  await page.getByRole('treeitem', { name: /Submodel 1/ }).click();
  await expect(node(page, 'Process 1')).toBeVisible();
  await path.getByRole('button', { name: 'Close Submodel' }).click();
  await expect(node(page, 'Submodel 1')).toBeVisible();

  // Ungroup puts the module back
  await node(page, 'Submodel 1').click();
  await objectMenu(page, 'Submodel: Ungroup');
  await expect(node(page, 'Process 1')).toBeVisible();
  await expect(node(page, 'Submodel 1')).toHaveCount(0);
});

test('connections to and from a Submodel choose the module inside', async ({ page }) => {
  await dropModule(page, 'Process', 300, 120);
  await node(page, 'Process 1').click();
  await objectMenu(page, 'Submodel: Create from Selection');
  await page.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } });
  await dropModule(page, 'Create', 80, 300);
  await page.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } });
  await dropModule(page, 'Dispose', 560, 300);
  await page.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } });

  await handle(page, 'Create 1', 'out').dragTo(handle(page, 'Submodel 1', 'in'));
  const dialog = page.getByRole('dialog', { name: 'Connect through a Submodel' });
  await expect(dialog.getByLabel('To module')).toContainText('Process 1');
  await dialog.getByRole('button', { name: 'OK' }).click();
  await expect(page.getByText('Connected Create 1 to Process 1.')).toBeVisible();

  await handle(page, 'Submodel 1', 'out').dragTo(handle(page, 'Dispose 1', 'in'));
  await expect(dialog.getByLabel('From module')).toContainText('Process 1');
  await dialog.getByRole('button', { name: 'OK' }).click();
  await expect(page.locator('.react-flow__edge')).toHaveCount(2);
});

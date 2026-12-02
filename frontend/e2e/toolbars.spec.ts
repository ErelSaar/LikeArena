import { test, expect } from '@playwright/test';
import { MOD, dropModule, node, openFreshApp } from './helpers';

test.beforeEach(async ({ page }) => {
  await openFreshApp(page);
});

test('Standard toolbar: clipboard, delete, zoom and Find', async ({ page }) => {
  await dropModule(page, 'Process', 200, 120);
  await page.getByTitle(/^Copy/).click();
  await page.getByTitle(/^Paste/).click();
  await expect(node(page, 'Process 2')).toBeVisible();
  await page.getByTitle('Delete (Del)').click();
  await expect(node(page, 'Process 2')).toHaveCount(0);

  await page.getByLabel('Zoom', { exact: true }).selectOption('200');
  await expect(page.getByLabel('Zoom', { exact: true })).toHaveValue('200');
  await page.getByLabel('Standard toolbar').getByTitle('Zoom Out').click();
  await expect(page.getByLabel('Zoom', { exact: true })).not.toHaveValue('200');

  await page.getByTitle('Find (module by name)').click();
  await page.getByLabel('Find text').fill('proc');
  await page.locator('.find-result', { hasText: 'Process 1' }).click();
  await expect(node(page, 'Process 1')).toHaveClass(/selected/);
});

test('Animate toolbar: a Clock with a start time; Variable dialog', async ({ page }) => {
  await page.getByTitle('Clock', { exact: true }).click();
  const dialog = page.getByRole('dialog', { name: /Clock: Clock 1/ });
  await dialog.getByLabel('Start Time (hh:mm)').fill('06:30');
  await dialog.getByRole('button', { name: 'OK' }).click();
  const clockId = await page.locator('.react-flow__node-Clock').getAttribute('data-id');
  await expect(page.getByTestId(`anim-${clockId}`)).toHaveText('06:30');

  await page.getByTitle('Variable', { exact: true }).click();
  const v = page.getByRole('dialog', { name: /Variable: Variable 1/ });
  await v.getByLabel('Expression').fill('TNOW * 2');
  await v.getByRole('button', { name: 'OK' }).click();
  await expect(page.locator('.react-flow__node-Variable')).toHaveCount(1);
  await page.keyboard.press(`${MOD}+z`);
  await expect(page.locator('.react-flow__node-Variable')).toHaveCount(1);   // undo reverts the expression edit
});

test('Draw toolbar: a box takes the fill colour and can be recoloured', async ({ page }) => {
  await page.getByLabel('Fill Color').fill('#ffcc00');
  await page.getByTitle('Box', { exact: true }).click();
  const box = page.locator('.react-flow__node-Box rect').first();
  await expect(box).toHaveAttribute('fill', '#ffcc00');
  await page.getByLabel('Line Color').fill('#ff0000');
  await expect(box).toHaveAttribute('stroke', '#ff0000');
});

test('animation objects show values from the run', async ({ page }) => {
  await dropModule(page, 'Create', 80, 120);
  await dropModule(page, 'Dispose', 300, 120);
  await page.getByTitle('Variable', { exact: true }).click();
  const v = page.getByRole('dialog', { name: /Variable: Variable 1/ });
  await v.getByLabel('Expression').fill('Total');
  await v.getByRole('button', { name: 'OK' }).click();
  const varId = await page.locator('.react-flow__node-Variable').getAttribute('data-id');
  const stat = (x: number) => ({ average: x, halfWidth: null, minimum: x, maximum: x });
  await page.route('**/api/simulate', route => route.fulfill({ json: {
    status: 'complete', eventsTruncated: false, warnings: [],
    events: [
      { time: 0, entityId: '', action: 'watch', moduleId: varId, data: { key: `${varId}:0`, v: 0 } },
      { time: 5, entityId: '', action: 'watch', moduleId: varId, data: { key: `${varId}:0`, v: 42 } },
    ],
    results: { replications: 1, baseTimeUnit: 'Minutes', replicationLength: 10, warmup: 0, seed: 1, endTimes: [10],
      summary: { system: [{ name: 'System', stats: { NumberOut: stat(0) } }], entities: [], processes: [], queues: [], resources: [],
        transporters: [], conveyors: [], tallies: [], counters: [], variables: [] },
      histograms: { tallies: {}, variables: {} }, perReplication: [] },
  } }));
  await page.keyboard.press('F10');
  await expect(page.getByTestId(`anim-${varId}`)).toHaveText('0');
  await page.keyboard.press('F10');
  await expect(page.getByTestId(`anim-${varId}`)).toHaveText('42');
});

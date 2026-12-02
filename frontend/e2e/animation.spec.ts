import { test, expect } from '@playwright/test';
import { dropModule, node, moduleCount, openFreshApp } from './helpers';

// One server run is mocked: e1 and e2 arrive at 0 and 1, the machine serves 0-30 and 30-60, run ends at 100.
const ev = (time: number, entityId: string, action: string, moduleId: string, data?: Record<string, unknown>) =>
  ({ time, entityId, action, moduleId, data });

async function setup(page: import('@playwright/test').Page) {
  await dropModule(page, 'Create', 80, 120);
  await dropModule(page, 'Process', 280, 120);
  await dropModule(page, 'Dispose', 480, 120);
  const [c, p, d] = await Promise.all(['Create 1', 'Process 1', 'Dispose 1'].map(n => node(page, n).getAttribute('data-id')));
  const events = [
    ev(0, 'e1', 'create', c!, { type: 'Entity 1' }), ev(0, 'e1', 'queue', p!), ev(0, 'e1', 'seize', p!, { resources: [['Resource 1', 1]] }),
    ev(0, 'e1', 'delay', p!, { duration: 30 }),
    ev(1, 'e2', 'create', c!, { type: 'Entity 1' }), ev(1, 'e2', 'queue', p!),
    ev(30, 'e1', 'release', p!, { resources: [['Resource 1', 1]] }), ev(30, 'e1', 'dispose', d!),
    ev(30, 'e2', 'seize', p!, { resources: [['Resource 1', 1]] }), ev(30, 'e2', 'delay', p!, { duration: 30 }),
    ev(60, 'e2', 'release', p!, { resources: [['Resource 1', 1]] }), ev(60, 'e2', 'dispose', d!),
  ];
  const stat = (v: number) => ({ average: v, halfWidth: null, minimum: v, maximum: v });
  await page.route('**/api/simulate', route => route.fulfill({ json: {
    status: 'complete', events, eventsTruncated: false, warnings: [],
    results: { replications: 1, baseTimeUnit: 'Minutes', replicationLength: 100, warmup: 0, seed: 1, endTimes: [100],
      summary: { system: [{ name: 'System', stats: { NumberOut: stat(2) } }], entities: [], processes: [], queues: [], resources: [],
        transporters: [], conveyors: [], tallies: [], counters: [], variables: [] },
      histograms: { tallies: {}, variables: {} }, perReplication: [] },
  } }));
  return { c: c!, p: p!, d: d! };
}

const clock = async (page: import('@playwright/test').Page) =>
  Number((await page.getByTestId('sim-clock').textContent())!.replace('T = ', ''));

test.beforeEach(async ({ page }) => {
  await openFreshApp(page);
});

test('Step walks the animation one entity move at a time; queues, resources and counters follow', async ({ page }) => {
  const { c, p, d } = await setup(page);
  await page.keyboard.press('F10');           // run + first move
  await expect.poll(() => clock(page)).toBe(0);
  await expect(page.getByTestId(`service-${p}`)).toHaveAttribute('data-count', '1');
  await expect(page.getByTestId('resource-Resource 1')).toHaveAttribute('data-state', 'busy');
  // The move is highlighted: the modules it passed and the entity, and described in the status bar.
  await expect(page.getByTestId(`step-module-${c}`)).toBeVisible();
  await expect(page.getByTestId(`step-module-${p}`)).toBeVisible();
  await expect(page.getByTestId('step-entity')).toHaveCount(1);
  await expect(page.getByText('Step: entity 1 (Entity 1) starts a delay at Process 1 — t = 0')).toBeVisible();
  await page.keyboard.press('F10');
  await expect.poll(() => clock(page)).toBe(1);
  await expect(page.getByTestId(`queue-${p}`)).toHaveAttribute('data-count', '1');
  await expect(page.getByTestId(`counter-${c}`)).toHaveText('2');
  await page.keyboard.press('F10');          // e1 leaves at 30 ...
  await expect.poll(() => clock(page)).toBe(30);
  await expect(page.getByTestId(`counter-${d}`)).toHaveText('1');
  await expect(page.getByTestId(`step-module-${d}`)).toBeVisible();
  await expect(page.getByTestId(`queue-${p}`)).toHaveAttribute('data-count', '1');
  await page.keyboard.press('F10');          // ... then e2 is served at the same time
  await expect(page.getByTestId(`queue-${p}`)).toHaveCount(0);
  await expect(page.getByTestId(`step-module-${d}`)).toHaveCount(0);
  // Go hides the step highlight.
  await page.getByTitle('Animation speed').fill('1');
  await page.keyboard.press('F5');
  await expect(page.getByTestId('step-entity')).toHaveCount(0);
});

test('entities show their picture; Assign Picture changes it during the run', async ({ page }) => {
  await dropModule(page, 'Create', 80, 120);
  await dropModule(page, 'Assign', 280, 120);
  await dropModule(page, 'Dispose', 480, 120);
  const [c, a] = await Promise.all(['Create 1', 'Assign 1'].map(n => node(page, n).getAttribute('data-id')));
  const events = [
    ev(0, 'e1', 'create', c!, { type: 'Entity 1', picture: 'Truck' }), ev(0, 'e1', 'hold', a!),
    ev(5, 'e1', 'assign', a!, { type: 'Entity 1', picture: 'Red Ball' }), ev(5, 'e1', 'hold', a!),
  ];
  await page.route('**/api/simulate', route => route.fulfill({ json: {
    status: 'complete', events, eventsTruncated: false, warnings: [],
    results: { replications: 1, baseTimeUnit: 'Minutes', replicationLength: 10, warmup: 0, seed: 1, endTimes: [10],
      summary: {}, histograms: { tallies: {}, variables: {} }, perReplication: [] },
  } }));
  await page.keyboard.press('F10');
  const pic = page.locator(`[data-testid="queue-${a}"] [data-picture]`);
  await expect(pic).toHaveAttribute('data-picture', 'Truck');
  await expect(pic.getByTestId('step-entity')).toHaveCount(1);
  await page.keyboard.press('F10');
  await expect(pic).toHaveAttribute('data-picture', 'Red Ball');
});

test('Go animates in simulated time; Pause stops the clock; editing is locked until End', async ({ page }) => {
  await setup(page);
  await page.getByTitle('Animation speed').fill('1');        // 10 time units per second
  await page.keyboard.press('F5');
  await expect.poll(() => clock(page)).toBeGreaterThan(2);
  await page.keyboard.press('Escape');                       // Pause
  const paused = await clock(page);
  await page.waitForTimeout(400);
  expect(await clock(page)).toBe(paused);

  await node(page, 'Process 1').click({ force: true });
  await page.keyboard.press('Backspace');
  expect(await moduleCount(page)).toBe(3);
  await expect(page.getByText('The model cannot be edited during a run. Press End to edit.')).toBeVisible();

  await page.getByTitle('End', { exact: true }).click();
  await node(page, 'Process 1').click();
  await page.keyboard.press('Backspace');
  expect(await moduleCount(page)).toBe(2);
});

test('Fast-Forward finishes the run and offers the report', async ({ page }) => {
  await setup(page);
  await page.getByTitle('Fast-Forward').click();
  const box = page.getByRole('alertdialog');
  await expect(box).toContainText('The simulation has run to completion.');
  await box.getByRole('button', { name: 'Yes' }).click();
  await expect(page.getByRole('dialog', { name: 'Category Overview' })).toBeVisible();
  expect(await clock(page)).toBe(100);
});

test('Named views: a hot key brings back a saved view', async ({ page }) => {
  await dropModule(page, 'Process', 200, 150);
  const viewport = page.locator('.react-flow__viewport');
  await page.locator('.menu-item', { hasText: 'View' }).click();
  await page.getByRole('menuitem', { name: 'Named Views...' }).click();
  await page.getByLabel('View name').fill('Plant');
  await page.getByRole('textbox', { name: 'Hot key' }).fill('p');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('cell', { name: 'Plant' })).toBeVisible();
  await page.getByRole('button', { name: 'OK' }).click();
  const saved = await viewport.getAttribute('style');
  await page.getByLabel('Standard toolbar').getByTitle('Zoom In').click();
  await expect(viewport).not.toHaveAttribute('style', saved!);
  await page.locator('.react-flow__pane').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('p');
  await expect(viewport).toHaveAttribute('style', saved!);
});

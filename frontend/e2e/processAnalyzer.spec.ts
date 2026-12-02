import { test, expect } from '@playwright/test';
import { dropModule, openFreshApp } from './helpers';

// The simulation API is mocked: the queue waiting time of each replication
// depends on the capacity sent in the scenario's model.

test.beforeEach(async ({ page }) => {
  await openFreshApp(page);
});

test('Process Analyzer runs scenarios, compares a response and marks the best', async ({ page }) => {
  const sent: { capacity: number; replications: number; logEvents: boolean }[] = [];
  await page.route('**/api/simulate', async route => {
    const body = route.request().postDataJSON();
    const capacity = body.model.dataModules.resources[0].capacity;
    const reps = body.model.runSetup.replications;
    sent.push({ capacity, replications: reps, logEvents: body.logEvents });
    const perReplication = Array.from({ length: reps }, (_, i) => ({
      queues: { 'Process 1.Queue': { WaitingTime: (capacity === 1 ? 6 : 1) + (i % 3) } },
      system: { System: { NumberOut: 100 + i } },
    }));
    await route.fulfill({ json: { status: 'complete', events: [], eventsTruncated: false, warnings: [],
      results: { replications: reps, baseTimeUnit: 'Minutes', replicationLength: 480, warmup: 0, seed: 1, endTimes: [],
        summary: {}, histograms: {}, perReplication } } });
  });

  await dropModule(page, 'Create', 100, 100);
  await dropModule(page, 'Process', 300, 100);
  await dropModule(page, 'Dispose', 500, 100);
  await page.locator('.menu-item', { hasText: 'Tools' }).click();
  await page.getByRole('menuitem', { name: /Process Analyzer/ }).click();
  const pan = page.getByRole('dialog', { name: 'Process Analyzer' });

  await pan.getByRole('button', { name: 'Add Scenario' }).click();
  await pan.getByRole('button', { name: 'Add Scenario' }).click();
  await pan.getByLabel('Add control').selectOption('resource:Resource 1');
  await pan.getByLabel('Resource 1 in Scenario 2').fill('2');
  await pan.getByLabel('Resource 1 in Scenario 2').press('Enter');
  for (const name of ['Scenario 1', 'Scenario 2']) {
    await pan.getByLabel(`Replications of ${name}`).fill('6');
    await pan.getByLabel(`Replications of ${name}`).press('Enter');
  }
  await expect(pan).toBeVisible();   // Enter in a cell does not close the window

  await pan.getByRole('button', { name: /Run Scenarios/ }).click();
  await expect(pan.getByTestId('pan-status').nth(1)).toHaveText('Done (6 reps)');
  expect(sent).toEqual([{ capacity: 1, replications: 6, logEvents: false }, { capacity: 2, replications: 6, logEvents: false }]);

  await pan.getByLabel('Add response').selectOption('queues|Process 1.Queue|WaitingTime');
  await expect(pan.getByTestId('pan-response').first()).toHaveText(/^7\.0000 ± /);
  await expect(pan.getByTestId('pan-response').nth(1)).toHaveText(/^2\.0000 ± /);
  await pan.getByLabel(/Goal for Process 1.Queue/).selectOption('min');
  await expect(pan.locator('[data-best=true]')).toHaveCount(1);
  await expect(pan.getByTestId('pan-compare')).toContainText('Difference of averages: 5.0000');
  await expect(pan.getByTestId('pan-compare')).toContainText('statistically significant');

  // Changing the model makes the results stale.
  await pan.getByLabel('Resource 1 in Scenario 2').fill('3');
  await pan.getByLabel('Resource 1 in Scenario 2').press('Enter');
  await expect(pan.getByTestId('pan-status').nth(1)).toHaveText('Changed — run again');
  await expect(pan.getByTestId('pan-response').nth(1)).toHaveText('');
});

test('Process Analyzer reports invalid control values per scenario', async ({ page }) => {
  await page.route('**/api/simulate', route => route.abort());
  await dropModule(page, 'Process', 300, 100);
  await page.locator('.menu-item', { hasText: 'Tools' }).click();
  await page.getByRole('menuitem', { name: /Process Analyzer/ }).click();
  const pan = page.getByRole('dialog', { name: 'Process Analyzer' });
  await pan.getByRole('button', { name: 'Add Scenario' }).click();
  await pan.getByLabel('Add control').selectOption('resource:Resource 1');
  await pan.getByLabel('Resource 1 in Scenario 1').fill('0');
  await pan.getByLabel('Resource 1 in Scenario 1').press('Enter');
  await pan.getByRole('button', { name: /Run Scenarios/ }).click();
  await expect(pan.getByRole('alert')).toContainText('Scenario 1: Resource 1 capacity must be a whole number');
});

test('a scenario can run another saved model (Attach Program)', async ({ page }) => {
  const capacities: number[] = [];
  await page.route('**/api/simulate', async route => {
    const body = route.request().postDataJSON();
    capacities.push(body.model.dataModules.resources[0].capacity);
    await route.fulfill({ json: { status: 'complete', events: [], eventsTruncated: false, warnings: [],
      results: { replications: 1, baseTimeUnit: 'Minutes', replicationLength: 480, warmup: 0, seed: 1, endTimes: [],
        summary: {}, histograms: {}, perReplication: [{ system: { System: { NumberOut: 1 } } }] } } });
  });
  await dropModule(page, 'Process', 300, 100);
  await page.locator('.menu-item', { hasText: 'Tools' }).click();
  await page.getByRole('menuitem', { name: /Process Analyzer/ }).click();
  const pan = page.getByRole('dialog', { name: 'Process Analyzer' });
  await pan.getByRole('button', { name: 'Add Scenario' }).click();
  const other = { format: 'likearena', formatVersion: 2, model: { nodes: [], edges: [],
    dataModules: { resources: [{ name: 'Resource 1', type: 'Fixed Capacity', capacity: 4 }] } } };
  await pan.getByLabel('Program file').setInputFiles({ name: 'Two Queues.likearena', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(other)) });
  await expect(pan.getByRole('status')).toContainText('Attached program "Two Queues"');
  await pan.getByLabel('Program of Scenario 1').selectOption({ label: 'Two Queues' });
  await pan.getByRole('button', { name: /Run Scenarios/ }).click();
  await expect(pan.getByTestId('pan-status').first()).toHaveText('Done (1 rep)');
  expect(capacities).toEqual([4]);
});

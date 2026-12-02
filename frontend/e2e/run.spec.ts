import { test, expect, type Page } from '@playwright/test';
import { dropModule, node, openFreshApp } from './helpers';

// The simulation API is mocked here so the UI flow is tested without the
// Python backend; the engine itself is covered by backend/tests.

const summaryStat = (average: number, halfWidth: number | null = null) => ({ average, halfWidth, minimum: average, maximum: average });

const RESULTS = {
  status: 'complete',
  events: [],
  eventsTruncated: false,
  warnings: [{ message: 'Replication length is Infinite', moduleId: null, severity: 'warning' }],
  results: {
    replications: 2, baseTimeUnit: 'Minutes', replicationLength: 480, warmup: 0, seed: 12345, endTimes: [480, 480],
    summary: {
      system: [{ name: 'System', stats: { NumberOut: summaryStat(95, 3.2) } }],
      entities: [{ name: 'Entity 1', stats: { TotalTime: summaryStat(12.5, 1.1), NumberIn: summaryStat(100), NumberOut: summaryStat(95), WIP: summaryStat(2.4) } }],
      processes: [], queues: [{ name: 'Process 1.Queue', stats: { WaitingTime: summaryStat(7.25) } }],
      resources: [{ name: 'Resource 1', stats: { ScheduledUtilization: summaryStat(0.8123, 0.02) } }],
      tallies: [], counters: [], variables: [],
    },
    histograms: { tallies: { 'Cycle Time': { observations: 3, bins: [{ from: 0, to: 1, count: 1 }, { from: 1, to: 2, count: 2 }] } }, variables: {} },
    perReplication: [],
  },
};

async function threeModules(page: Page) {
  await dropModule(page, 'Create', 100, 100);
  await dropModule(page, 'Process', 300, 100);
  await dropModule(page, 'Dispose', 500, 100);
}

test.beforeEach(async ({ page }) => {
  await openFreshApp(page);
});

test('Go (F5) runs and, at the end, offers the Category Overview report; CSV export works', async ({ page }) => {
  let sent: { model: { nodes: unknown[] } } | null = null;
  await page.route('**/api/simulate', async route => {
    sent = route.request().postDataJSON();
    await route.fulfill({ json: RESULTS });
  });
  await threeModules(page);
  await page.keyboard.press('F5');                        // runs, then animates replication 1
  await page.getByTitle('Fast-Forward').click();           // skip the animation
  await page.getByRole('alertdialog').getByRole('button', { name: 'Yes' }).click();
  const report = page.getByRole('dialog', { name: 'Category Overview' });
  await expect(report).toBeVisible();
  expect(sent!.model.nodes).toHaveLength(3);
  await expect(report.getByRole('heading', { name: 'Key Performance Indicators' })).toBeVisible();
  await expect(report.getByRole('row', { name: /Resource 1 0\.8123 0\.0200/ })).toBeVisible();
  await expect(report.getByRole('row', { name: /Entity 1 100 \(Insufficient\)/ })).toBeVisible();
  await expect(report.getByRole('img', { name: /Tally: Cycle Time/ })).toBeVisible();
  await expect(report.getByText('Replication length is Infinite')).toBeVisible();

  const download = page.waitForEvent('download');
  await report.getByRole('button', { name: 'Export CSV' }).click();
  expect((await download).suggestedFilename()).toBe('Untitled Model - results.csv');

  await report.getByRole('button', { name: 'Close report' }).click();
  await expect(report).toHaveCount(0);
  await page.getByTitle('Reports').click();
  await expect(page.getByRole('dialog', { name: 'Category Overview' })).toBeVisible();
});

test('model errors are listed and Find selects the module', async ({ page }) => {
  await threeModules(page);
  const processId = await node(page, 'Process 1').getAttribute('data-id');
  await page.route('**/api/simulate', route => route.fulfill({
    status: 422,
    json: { detail: { message: 'The model has 1 error. Fix it and run again.', errors: [
      { message: "'Process 1': exit is not connected.", moduleId: processId, severity: 'error' }], warnings: [] } },
  }));
  await page.getByTitle('Go (F5)').click();
  const box = page.getByRole('dialog', { name: 'Errors/Warnings' });
  await expect(box).toContainText("'Process 1': exit is not connected.");
  await box.getByRole('button', { name: 'Find' }).click();
  await expect(box).toHaveCount(0);
  await expect(node(page, 'Process 1')).toHaveClass(/selected/);
});

test('unreachable server shows a clear message', async ({ page }) => {
  await threeModules(page);
  await page.route('**/api/simulate', route => route.abort());
  await page.getByTitle('Go (F5)').click();
  await expect(page.getByRole('alertdialog')).toContainText('server is not reachable');
});

test('Run Setup: base time units, seed and infinite length are saved and undoable', async ({ page }) => {
  await page.getByTitle('Run Setup...').click();
  await page.getByLabel('Infinite replication length').check();
  await expect(page.getByText('Infinite', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'OK' }).click();
  await page.getByTitle('Run Setup...').click();
  await expect(page.getByLabel('Infinite replication length')).toBeChecked();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
  await page.getByTitle('Run Setup...').click();
  await expect(page.getByLabel('Infinite replication length')).not.toBeChecked();
});

test('Category by Replication shows one replication and exports every replication', async ({ page }) => {
  const results = structuredClone(RESULTS);
  results.results.perReplication = [
    { endTime: 480, system: { System: { NumberOut: 92 } }, queues: { 'Process 1.Queue': { WaitingTime: 6.5 } },
      resources: { 'Resource 1': { ScheduledUtilization: 0.8 } } },
    { endTime: 470, system: { System: { NumberOut: 98 } }, queues: { 'Process 1.Queue': { WaitingTime: 8 } },
      resources: { 'Resource 1': { ScheduledUtilization: 0.8246 } } },
  ] as never[];
  results.results.endTimes = [480, 470];
  await page.route('**/api/simulate', route => route.fulfill({ json: results }));
  await threeModules(page);
  await page.keyboard.press('F5');
  await page.getByTitle('Fast-Forward').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Yes' }).click();
  const report = page.getByRole('dialog', { name: 'Category Overview' });
  await report.getByRole('combobox', { name: 'Report' }).selectOption({ label: 'Category by Replication: 2' });
  await expect(report.getByText('Category by Replication — Replication 2 of 2')).toBeVisible();
  await expect(report.getByText('2 of 2 — values of this replication only')).toBeVisible();
  await expect(report.getByRole('row', { name: 'System 98' })).toBeVisible();
  await expect(report.getByRole('row', { name: 'Process 1.Queue 8.0000' })).toBeVisible();
  await expect(report.getByRole('row', { name: 'Resource 1 0.8246' })).toBeVisible();
  await expect(report.getByRole('heading', { name: 'Histograms' })).toHaveCount(0);   // pooled: overview only

  const download = page.waitForEvent('download');
  await report.getByRole('button', { name: 'Export CSV' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('Untitled Model - by replication.csv');
  const csv = await (await import('node:fs/promises')).readFile((await file.path())!, 'utf8');
  expect(csv.split('\n')).toContain('1,Queue,Process 1.Queue,Waiting Time,6.5');

  await report.getByRole('combobox', { name: 'Report' }).selectOption({ label: 'Category Overview' });
  await expect(report.getByRole('row', { name: /Resource 1 0\.8123 0\.0200/ })).toBeVisible();
});

test('the Frequencies report gives the time in each resource state', async ({ page }) => {
  const results = structuredClone(RESULTS);
  (results.results.summary as Record<string, unknown>).frequencies = [
    { name: 'Machine: Working', stats: { Percent: summaryStat(62.5), Occurrences: summaryStat(12), AverageTime: summaryStat(25) } },
    { name: 'Machine: Smoking Break', stats: { Percent: summaryStat(12.5), Occurrences: summaryStat(6), AverageTime: summaryStat(10) } },
  ];
  await page.route('**/api/simulate', route => route.fulfill({ json: results }));
  await threeModules(page);
  await page.keyboard.press('F5');
  await page.getByTitle('Fast-Forward').click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Yes' }).click();
  const report = page.getByRole('dialog', { name: 'Category Overview' });
  await expect(report.getByText('Frequencies — Resource States').first()).toBeVisible();
  await expect(report.getByRole('row', { name: /Machine: Smoking Break 12\.50/ })).toBeVisible();
});

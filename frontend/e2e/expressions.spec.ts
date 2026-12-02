import { test, expect } from '@playwright/test';
import { dropModule, node, openFreshApp } from './helpers';

// The expression check is mocked (the backend parser is covered by backend/tests):
// 'Speed' is unknown, everything else is valid.
const NAMES = { variables: [{ name: 'Limit', rows: 0, columns: 0 }], attributes: [], queues: ['Process 1.Queue'],
  resources: ['Resource 1'], counters: [], stations: [], sequences: [] };

test.beforeEach(async ({ page }) => {
  await openFreshApp(page);
  await page.route('**/api/expression', async route => {
    const { expressions } = route.request().postDataJSON() as { expressions: string[] };
    await route.fulfill({ json: {
      results: expressions.map(e => ({ expression: e, error: /speed/i.test(e) ? "Unknown name 'Speed' (not a variable or attribute)" : null })),
      names: NAMES,
    } });
  });
});

test('a condition is checked while typing and built with the Expression Builder', async ({ page }) => {
  await dropModule(page, 'Decide', 200, 120);
  await node(page, 'Decide 1').dblclick();
  const dialog = page.getByRole('dialog', { name: 'Decide: Decide 1' });
  await dialog.getByRole('combobox').selectOption('2-Way by Condition');
  const field = dialog.getByRole('textbox', { name: 'Condition' });

  await field.fill('Speed > 1');
  await expect(dialog.getByRole('alert')).toHaveText("Unknown name 'Speed' (not a variable or attribute)");
  await expect(field).toHaveAttribute('aria-invalid', 'true');

  await field.fill('');
  await expect(dialog.getByRole('alert')).toHaveCount(0);

  // Right-click opens the builder; clicking an item inserts it at the cursor.
  await field.click({ button: 'right' });
  const builder = page.getByRole('dialog', { name: 'Expression Builder — Condition' });
  await expect(builder).toBeVisible();
  await builder.getByRole('option', { name: 'Queue (1)' }).click();
  await builder.getByRole('button', { name: /^NQ\(Process 1\.Queue\)/ }).click();
  await builder.getByLabel('Current Expression:').press('End');
  await builder.getByLabel('Current Expression:').pressSequentially(' > ');
  await builder.getByRole('option', { name: 'Variables (1)' }).click();
  await builder.getByRole('button', { name: /^Limit/ }).click();
  await expect(builder.getByLabel('Current Expression:')).toHaveValue('NQ(Process 1.Queue) > Limit');
  await expect(builder.getByRole('status', { name: 'Expression check' })).toHaveText('✓ Valid expression');

  // Escape closes only the builder; the field keeps its value.
  await page.keyboard.press('Escape');
  await expect(builder).toHaveCount(0);
  await expect(dialog).toBeVisible();
  await expect(field).toHaveValue('');

  await dialog.getByTitle('Expression Builder: Condition').click();
  await builder.getByRole('option', { name: 'Queue (1)' }).click();
  await builder.getByRole('button', { name: /^NQ\(Process 1\.Queue\)/ }).click();
  await builder.getByRole('button', { name: 'OK' }).click();
  await expect(builder).toHaveCount(0);
  await expect(field).toHaveValue('NQ(Process 1.Queue)');
  await expect(dialog.getByTestId('expression-ok')).toBeVisible();
});

test('Assign values are checked against the attributes the dialog itself assigns', async ({ page }) => {
  let lastModel: { nodes: { config: { assignments?: { attributeName?: string }[] } }[] } | null = null;
  await page.unroute('**/api/expression');
  await page.route('**/api/expression', async route => {
    const body = route.request().postDataJSON();
    lastModel = body.model;
    const known = JSON.stringify(body.model).includes('"attributeName":"Speed"');
    await route.fulfill({ json: {
      results: body.expressions.map((e: string) => ({ expression: e, error: !known && /speed/i.test(e) ? "Unknown name 'Speed'" : null })),
      names: NAMES,
    } });
  });
  await dropModule(page, 'Assign', 200, 120);
  await node(page, 'Assign 1').dblclick();
  const dialog = page.getByRole('dialog', { name: 'Assign: Assign 1' });
  await dialog.getByRole('textbox', { name: 'New value 1' }).fill('Speed * 2');
  await expect(dialog.getByRole('alert')).toHaveText("Unknown name 'Speed'");
  await dialog.getByPlaceholder(/Attribute name|Variable name/).first().fill('Speed');
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  expect(JSON.stringify(lastModel)).toContain('"attributeName":"Speed"');   // the unsaved dialog draft was checked
});

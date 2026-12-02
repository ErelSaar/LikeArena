import { test, expect } from '@playwright/test';
import { openFreshApp } from './helpers';

const FIT = {
  summary: { count: 6, minimum: 1, maximum: 6, mean: 3.5, stdDev: 1.87, integer: true },
  histogram: { edges: [0.5, 1.5, 2.5, 3.5, 4.5, 5.5, 6.5], counts: [1, 1, 1, 1, 1, 1], relative: [1 / 6, 1 / 6, 1 / 6, 1 / 6, 1 / 6, 1 / 6] },
  fits: [
    { distribution: 'UNIF', expression: 'UNIF(1, 6)', squareError: 0.001, chiSquare: null, ks: { statistic: 0.1, pValue: 0.9 },
      params: {}, cellProbabilities: [0.1, 0.2, 0.2, 0.2, 0.2, 0.1], curve: [[0.5, 0.15], [6.5, 0.15]] },
    { distribution: 'EXPO', expression: '1 + EXPO(2.5)', squareError: 0.05, chiSquare: null, ks: { statistic: 0.4, pValue: 0.001 },
      params: {}, cellProbabilities: [0.3, 0.2, 0.15, 0.1, 0.08, 0.05], curve: [[0.5, 0.3], [6.5, 0.02]] },
  ],
  empirical: { CONT: 'CONT(0, 0.5, 1, 6.5)' },
};

test.beforeEach(async ({ page }) => {
  await openFreshApp(page);
});

test('Input Analyzer fits pasted data and shows the ranked fits', async ({ page }) => {
  let sent: unknown = null;
  await page.route('**/api/fit', async route => {
    sent = route.request().postDataJSON();
    await route.fulfill({ json: FIT });
  });
  await page.locator('.menu-item', { hasText: 'Tools' }).click();
  await page.getByRole('menuitem', { name: /Input Analyzer/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Input Analyzer' });
  await dialog.getByLabel('Data values').fill('1 2 3\n4,5;6');
  await expect(dialog.getByText('6 values')).toBeVisible();
  await dialog.getByRole('button', { name: 'Fit All' }).click();

  expect(sent).toEqual({ values: [1, 2, 3, 4, 5, 6], intervals: null });
  await expect(dialog.getByTestId('ia-summary')).toContainText('Number of data points: 6');
  await expect(dialog.getByTestId('ia-bar')).toHaveCount(6);
  await expect(dialog.getByTestId('ia-fit-row')).toHaveCount(2);
  await expect(dialog.getByLabel('Fitted expression')).toHaveValue('UNIF(1, 6)');
  await expect(dialog.getByTestId('ia-fit-row').first()).toContainText('> 0.75');

  await dialog.getByTestId('ia-fit-row').nth(1).click();
  await expect(dialog.getByLabel('Fitted expression')).toHaveValue('1 + EXPO(2.5)');
  await expect(dialog.getByLabel('Empirical CONT')).toHaveValue('CONT(0, 0.5, 1, 6.5)');
});

test('Input Analyzer shows server and input errors', async ({ page }) => {
  await page.route('**/api/fit', route => route.fulfill({ status: 422, json: { detail: { message: 'At least 5 data values are needed (got 2).' } } }));
  await page.locator('.menu-item', { hasText: 'Tools' }).click();
  await page.getByRole('menuitem', { name: /Input Analyzer/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Input Analyzer' });
  await dialog.getByLabel('Data values').fill('1 abc');
  await expect(dialog.getByText('"abc" is not a number.')).toBeVisible();
  await dialog.getByLabel('Data values').fill('1 2');
  await dialog.getByRole('button', { name: 'Fit All' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('At least 5 data values are needed (got 2).');
});

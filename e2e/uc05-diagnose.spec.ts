import { expect, login, test } from './fixtures';
import messages from '../shared/messages.json';

const M = messages.diagnose;

async function openDiagnose(page: import('@playwright/test').Page) {
  await login(page);
  await page.getByRole('main').getByRole('link', { name: /Diagnose Appliance/ }).click();
  await expect(page.getByRole('heading', { name: 'Diagnose Appliance' })).toBeVisible();
}

async function diagnose(page: import('@playwright/test').Page, appliance: string, symptom: string) {
  await page.getByLabel('Appliance', { exact: true }).selectOption({ label: appliance });
  await page.getByLabel(M.symptom).fill(symptom);
  await page.getByRole('button', { name: M.submit }).click();
}

test.describe('AHMA-05 Diagnose Appliance Malfunction', () => {
  test('TC-05-S1 diagnoses the refrigerator: probable cause, next step, disclaimer and demo label', async ({ page }) => {
    await openDiagnose(page);
    await diagnose(page, 'Kitchen refrigerator (Samsung RF28R7351SR)', 'Not cooling well and the freezer is frosted');
    await expect(page.getByRole('heading', { name: M.resultTitle })).toBeVisible();
    await expect(page.getByTestId('probable-cause')).toHaveText('Dirty condenser coils or a blocked air vent inside the refrigerator.');
    await expect(page.getByTestId('recommended-step')).toContainText('vacuum the condenser coils');
    await expect(page.getByText(M.disclaimer)).toBeVisible();
    await expect(page.getByText(M.demoLabel)).toBeVisible();
    await expect(page.getByTestId('recommended-step')).not.toContainText(M.professional);
  });

  test('TC-05-S2 A.2: a safety-critical diagnosis also recommends a qualified professional', async ({ page }) => {
    await openDiagnose(page);
    await diagnose(page, 'Central HVAC unit (Carrier 24ACC636A003)', 'I smell gas near the furnace');
    await expect(page.getByText(`${M.safetyCritical}:`)).toBeVisible();
    await expect(page.getByTestId('recommended-step')).toContainText(M.professional);
    await page.getByRole('button', { name: M.another }).click();
    await diagnose(page, 'Washing machine (LG)', 'The washer shakes hard during the spin cycle');
    await expect(page.getByTestId('probable-cause')).toHaveText('The load is unbalanced or the washing machine is not level.');
  });

  test('TC-05-S3 A.1: Cancel discards the entries and returns to the Dashboard', async ({ page }) => {
    await openDiagnose(page);
    await page.getByLabel(M.symptom).fill('Some text');
    await page.getByRole('button', { name: M.cancel }).click();
    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  });

  test('TC-05-R1 E.1 and E.3: a blank symptom asks for an entry; an unknown symptom has no diagnosis', async ({ page }) => {
    await openDiagnose(page);
    await diagnose(page, 'Central HVAC unit (Carrier 24ACC636A003)', '   ');
    await expect(page.locator('#symptom-error')).toHaveText(M.symptomRequired);
    await expect(page.getByLabel(M.symptom)).toHaveAttribute('aria-invalid', 'true');
    await page.getByLabel(M.symptom).fill('It makes me sad');
    await page.getByRole('button', { name: M.submit }).click();
    await expect(page.getByRole('alert')).toHaveText('No diagnosis found. Please contact a qualified technician.');
    await expect(page.getByRole('heading', { name: 'Diagnose Appliance' })).toBeVisible();
  });

  test('TC-05-R2 E.2: the AI service does not answer within 10 seconds', async ({ page }) => {
    test.setTimeout(60_000);
    await openDiagnose(page);
    const started = Date.now();
    await diagnose(page, 'Central HVAC unit (Carrier 24ACC636A003)', 'simulate timeout: weak airflow');
    await expect(page.getByRole('alert')).toHaveText('Diagnosis is unavailable right now. Please try again later.', { timeout: 20_000 });
    const waited = Date.now() - started;
    expect(waited).toBeGreaterThanOrEqual(9_500);
    expect(waited).toBeLessThan(15_000);
  });

  test('TC-05-R3 E.2: the AI service is unavailable', async ({ page }) => {
    await openDiagnose(page);
    await diagnose(page, 'Central HVAC unit (Carrier 24ACC636A003)', 'simulate outage');
    await expect(page.getByRole('alert')).toHaveText('Diagnosis is unavailable right now. Please try again later.');
  });

  test('TC-05-R4 a homeowner without appliances is told so and offered Add Appliance', async ({ page }) => {
    await page.goto('/register');
    await page.getByLabel('Full name').fill('New Homeowner');
    await page.getByLabel('Email address').fill('new.homeowner@example.com');
    await page.getByLabel('Password', { exact: true }).fill('Quiet-River-Stone-81');
    await page.getByLabel('Confirm password').fill('Quiet-River-Stone-81');
    await page.getByLabel('I accept the terms of use').check();
    await page.getByRole('button', { name: 'Submit' }).click();
    // Wait for the confirmation: leaving the page earlier could cancel the registration request.
    await expect(page.getByText(messages.register.success)).toBeVisible();
    await login(page, { name: 'New Homeowner', email: 'new.homeowner@example.com', password: 'Quiet-River-Stone-81' });
    await page.goto('/diagnose');
    await expect(page.getByText(M.noAppliances)).toBeVisible();
    await page.getByRole('main').getByRole('link', { name: 'Add Appliance' }).click();
    await expect(page.getByRole('heading', { name: 'Add Appliance' })).toBeVisible();
  });
});

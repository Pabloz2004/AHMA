import path from 'node:path';
import { displayDate, expect, files, isoDate, login, test } from './fixtures';
import messages from '../shared/messages.json';

const M = messages.service;

async function openRecordService(page: import('@playwright/test').Page) {
  await login(page);
  await page.goto('/schedule');
  await page.getByRole('link', { name: messages.schedule.recordService }).click();
  await expect(page.getByRole('heading', { name: M.chooseTaskTitle })).toBeVisible();
}

test.describe('AHMA-07 Record Completed Service', () => {
  test('TC-07-S1 records the HVAC filter replaced on 11/04/2026: next due 02/02/2027', async ({ page }) => {
    await openRecordService(page);
    await expect(page.getByText('Replace HVAC filter')).toBeVisible();
    await expect(page.getByText('Central HVAC unit · Next due date: 01/15/2027')).toBeVisible();
    await page.getByRole('button', { name: /Select: Replace HVAC filter/ }).click();
    await page.getByLabel(M.completionDate).fill('2026-11-04');
    await page.getByLabel(M.self).check();
    await page.getByRole('button', { name: M.save }).click();
    await expect(page.getByRole('heading', { name: messages.schedule.title })).toBeVisible();
    await expect(page.getByRole('status')).toHaveText(`${M.saved} ${M.nextDue} 02/02/2027.`);
    await expect(page.getByRole('row', { name: /Replace HVAC filter/ })).toContainText('02/02/2027');
  });

  test('TC-07-S2 A.1: a service provider with cost, notes and a receipt attachment', async ({ page }) => {
    await openRecordService(page);
    await page.getByRole('button', { name: /Select: Clean condenser coils/ }).click();
    const done = isoDate(-2);
    await page.getByLabel(M.completionDate).fill(done);
    await expect(page.getByLabel(M.providerName)).toHaveCount(0);
    await page.getByLabel(M.provider).check();
    await page.getByLabel(M.providerName).fill('Cool Air Services');
    await page.getByLabel(/^Cost in US dollars/).fill('149.50');
    await page.getByLabel(/^Notes/).fill('<b>Cleaned</b> the coils & checked the fan.');
    await page.getByLabel(/^Receipt or invoice/).setInputFiles(path.join(files, 'invoice.pdf'));
    await page.getByRole('button', { name: M.save }).click();
    const expected = new Date(`${done}T12:00:00`);
    expected.setDate(expected.getDate() + 180);
    const pad = (n: number) => String(n).padStart(2, '0');
    const next = `${pad(expected.getMonth() + 1)}/${pad(expected.getDate())}/${expected.getFullYear()}`;
    await expect(page.getByRole('status')).toHaveText(`${M.saved} ${M.nextDue} ${next}.`);
  });

  test('TC-07-S3 A.2: Record Repair for an appliance shows no next due date', async ({ page }) => {
    await openRecordService(page);
    await page.getByRole('button', { name: M.recordRepair }).click();
    await page.getByLabel('Appliance', { exact: true }).selectOption({ label: 'Washing machine (LG)' });
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByRole('heading', { name: M.repairTitle })).toBeVisible();
    await page.getByLabel(M.completionDate).fill(isoDate(0));
    await page.getByLabel(/^Receipt or invoice/).setInputFiles(path.join(files, 'receipt.jpg'));
    await page.getByRole('button', { name: M.save }).click();
    await expect(page.getByRole('status')).toHaveText(M.repairSaved);
    await expect(page.getByRole('row', { name: /Replace HVAC filter/ })).toContainText('01/15/2027');
  });

  test('TC-07-S4 A.3: Cancel discards the entries and returns to the Maintenance Schedule', async ({ page }) => {
    await openRecordService(page);
    await page.getByRole('button', { name: /Select: Replace HVAC filter/ }).click();
    await page.getByLabel(M.completionDate).fill('2026-11-04');
    await page.getByRole('button', { name: M.cancel }).click();
    await expect(page.getByRole('heading', { name: messages.schedule.title })).toBeVisible();
    await expect(page.getByRole('row', { name: /Replace HVAC filter/ })).toContainText(displayDate('2027-01-15'));
  });

  test('TC-07-R1 E.1: a completion date in the future or blank asks for a valid date', async ({ page }) => {
    await openRecordService(page);
    await page.getByRole('button', { name: /Select: Replace HVAC filter/ }).click();
    await page.getByLabel(M.completionDate).fill(isoDate(1));
    await page.getByRole('button', { name: M.save }).click();
    await expect(page.locator('#completionDate-error')).toHaveText(M.dateInvalid);
    await expect(page.getByRole('alert')).toHaveText(M.dateInvalid);
    await page.getByLabel(M.completionDate).fill('');
    await page.getByRole('button', { name: M.save }).click();
    await expect(page.locator('#completionDate-error')).toHaveText(M.dateInvalid);
  });

  test('TC-07-R2 E.2: cost, provider name, notes and attachment that break their rules are highlighted', async ({ page }) => {
    await openRecordService(page);
    await page.getByRole('button', { name: /Select: Replace HVAC filter/ }).click();
    await page.getByLabel(M.provider).check();
    await page.getByLabel(/^Cost in US dollars/).fill('100000');
    await page.getByLabel(/^Notes/).fill('n'.repeat(501));
    await page.getByLabel(/^Receipt or invoice/).setInputFiles(path.join(files, 'not-a-pdf.pdf'));
    await page.getByRole('button', { name: M.save }).click();
    await expect(page.locator('#providerName-error')).toHaveText(M.providerInvalid);
    await expect(page.locator('#cost-error')).toHaveText(M.costInvalid);
    await expect(page.locator('#notes-error')).toHaveText(M.notesInvalid);
    await expect(page.locator('#attachment-error')).toHaveText(M.attachmentInvalid);
    await page.goto('/schedule');
    await expect(page.getByRole('row', { name: /Replace HVAC filter/ })).toContainText('01/15/2027');
  });

  test('TC-07-R3 correcting a field clears its error; switching back to Self clears the provider error', async ({ page }) => {
    await openRecordService(page);
    await page.getByRole('button', { name: /Select: Replace HVAC filter/ }).click();
    await page.getByLabel(M.provider).check();
    await page.getByLabel(/^Cost in US dollars/).fill('-5');
    await page.getByRole('button', { name: M.save }).click();
    await expect(page.locator('#providerName-error')).toBeVisible();
    await expect(page.locator('#cost-error')).toBeVisible();
    await page.getByLabel(/^Cost in US dollars/).fill('25');
    await expect(page.locator('#cost-error')).toHaveCount(0);
    await expect(page.getByRole('alert')).toBeVisible();
    await page.getByLabel(M.self).check();
    await expect(page.locator('.field-error')).toHaveCount(0);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await page.getByRole('button', { name: M.save }).click();
    await expect(page.getByRole('status')).toContainText(M.saved);
  });
});


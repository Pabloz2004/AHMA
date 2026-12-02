import { displayDate, expect, isoDate, login, test } from './fixtures';
import messages from '../shared/messages.json';

const M = messages.schedule;

async function openCreateSchedule(page: import('@playwright/test').Page) {
  await login(page);
  await page.getByRole('main').getByRole('link', { name: /Maintenance Schedule/ }).click();
  await expect(page.getByRole('heading', { name: M.title })).toBeVisible();
  await page.getByRole('link', { name: M.createSchedule }).click();
  await expect(page.getByRole('heading', { name: M.createTitle })).toBeVisible();
}

test.describe('AHMA-06 Create Maintenance Schedule', () => {
  test('TC-06-S1 creates a task; it is confirmed and listed on the Maintenance Schedule', async ({ page }) => {
    await openCreateSchedule(page);
    await page.getByLabel('Appliance', { exact: true }).selectOption({ label: 'Washing machine (LG)' });
    await page.getByRole('button', { name: M.next }).click();
    await page.getByLabel(M.description).fill('Clean the drum and the door seal');
    await page.getByLabel(M.frequencyDays).fill('30');
    const due = isoDate(14);
    await page.getByLabel(M.firstDueDate).fill(due);
    await page.getByLabel(M.priority).selectOption('Medium');
    await page.getByRole('button', { name: M.save }).click();
    await expect(page.getByRole('heading', { name: M.title })).toBeVisible();
    await expect(page.getByRole('status')).toHaveText(M.saved);
    const row = page.getByRole('row', { name: /Clean the drum and the door seal/ });
    await expect(row).toContainText('Washing machine');
    await expect(row).toContainText(displayDate(due));
    await expect(row).toContainText('Medium');
  });

  test('TC-06-S2 Create Schedule from the Add Appliance confirmation, with today as the first due date', async ({ page }) => {
    await login(page);
    await page.goto('/appliances/new');
    await page.getByRole('button', { name: messages.appliance.skipPhoto }).click();
    await page.getByLabel('Name', { exact: true }).fill('Attic fan');
    await page.getByRole('button', { name: messages.appliance.save }).click();
    await page.getByRole('link', { name: messages.appliance.createSchedule }).click();
    await expect(page.getByText('Attic fan')).toBeVisible();
    await page.getByLabel(M.description).fill('Dust the fan blades');
    await page.getByLabel(M.frequencyDays).fill('90');
    await page.getByLabel(M.firstDueDate).fill(isoDate(0));
    await page.getByLabel(M.priority).selectOption('Low');
    await page.getByRole('button', { name: M.save }).click();
    await expect(page.getByRole('row', { name: /Dust the fan blades/ })).toContainText(displayDate(isoDate(0)));
  });

  test('TC-06-S3 A.1: Cancel discards the values and returns to the Maintenance Schedule', async ({ page }) => {
    await openCreateSchedule(page);
    await page.getByLabel('Appliance', { exact: true }).selectOption({ label: 'Central HVAC unit (Carrier 24ACC636A003)' });
    await page.getByRole('button', { name: M.next }).click();
    await page.getByLabel(M.description).fill('Not saved');
    await page.getByRole('button', { name: M.cancel }).click();
    await expect(page.getByRole('heading', { name: M.title })).toBeVisible();
    await expect(page.getByText('Not saved')).toHaveCount(0);
  });

  test('TC-06-R1 E.1/E.2: a frequency that is not a positive whole number and a past date are highlighted', async ({ page }) => {
    await openCreateSchedule(page);
    await page.getByLabel('Appliance', { exact: true }).selectOption({ label: 'Central HVAC unit (Carrier 24ACC636A003)' });
    await page.getByRole('button', { name: M.next }).click();
    await page.getByLabel(M.description).fill('Check the thermostat');
    await page.getByLabel(M.frequencyDays).fill('0');
    await page.getByLabel(M.firstDueDate).fill(isoDate(-1));
    await page.getByLabel(M.priority).selectOption('High');
    await page.getByRole('button', { name: M.save }).click();
    await expect(page.locator('#frequencyDays-error')).toHaveText(M.frequencyInvalid);
    await expect(page.locator('#firstDueDate-error')).toHaveText(M.dueDateInvalid);
    await expect(page.getByLabel(M.frequencyDays)).toHaveAttribute('aria-invalid', 'true');
    await page.getByLabel(M.frequencyDays).fill('1.5');
    await page.getByLabel(M.firstDueDate).fill(isoDate(1));
    await page.getByRole('button', { name: M.save }).click();
    await expect(page.locator('#frequencyDays-error')).toHaveText(M.frequencyInvalid);
    await expect(page.locator('#firstDueDate-error')).toHaveCount(0);
  });

  test('TC-06-R2 E.3: every blank required field is highlighted and no task is saved', async ({ page }) => {
    await openCreateSchedule(page);
    await page.getByRole('button', { name: M.next }).click();
    await expect(page.locator('#applianceId-error')).toHaveText(M.applianceRequired);
    await page.getByLabel('Appliance', { exact: true }).selectOption({ label: 'Kitchen refrigerator (Samsung RF28R7351SR)' });
    await page.getByRole('button', { name: M.next }).click();
    await page.getByRole('button', { name: M.save }).click();
    await expect(page.locator('#description-error')).toHaveText(M.descriptionInvalid);
    await expect(page.locator('#frequencyDays-error')).toHaveText(M.frequencyInvalid);
    await expect(page.locator('#firstDueDate-error')).toHaveText(M.dueDateRequired);
    await expect(page.locator('#priority-error')).toHaveText(M.priorityInvalid);
    await page.goto('/schedule');
    await expect(page.getByRole('row')).toHaveCount(3); // header + the two sample tasks
  });

  test('TC-06-R3 correcting the fields clears their errors, and the banner when no error remains', async ({ page }) => {
    await openCreateSchedule(page);
    await page.getByLabel('Appliance', { exact: true }).selectOption({ label: 'Washing machine (LG)' });
    await page.getByRole('button', { name: M.next }).click();
    await page.getByRole('button', { name: M.save }).click();
    await expect(page.getByRole('alert')).toHaveText(M.fixErrors);
    await page.getByLabel(M.description).fill('Clean the drum and the door seal');
    await expect(page.locator('#description-error')).toHaveCount(0);
    await expect(page.getByLabel(M.description)).not.toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#frequencyDays-error')).toBeVisible();
    await expect(page.getByRole('alert')).toBeVisible();
    await page.getByLabel(M.frequencyDays).fill('30');
    await page.getByLabel(M.firstDueDate).fill(isoDate(14));
    await page.getByLabel(M.priority).selectOption('Medium');
    await expect(page.locator('.field-error')).toHaveCount(0);
    await expect(page.locator('[aria-invalid="true"]')).toHaveCount(0);
    await expect(page.getByRole('alert')).toHaveCount(0);
  });
});


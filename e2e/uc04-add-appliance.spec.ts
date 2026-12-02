import path from 'node:path';
import { expect, files, login, test } from './fixtures';
import messages from '../shared/messages.json';

const M = messages.appliance;

async function openAddAppliance(page: import('@playwright/test').Page) {
  await login(page);
  await page.getByRole('main').getByRole('link', { name: /Add Appliance/ }).click();
  await expect(page.getByRole('heading', { name: 'Add Appliance' })).toBeVisible();
  await expect(page.getByText(M.instructionsTitle)).toBeVisible();
}

async function fillDetails(page: import('@playwright/test').Page, name: string) {
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByLabel(/^Type/).fill('Dishwasher');
  await page.getByLabel(/^Brand/).fill('Example Appliance Co.');
  await page.getByLabel(/^Model/).fill('EX-DW450');
  await page.getByLabel(/^Date acquired/).fill('2024-03-15');
  await page.getByLabel('Warranty (months)').fill('24');
}

test.describe('AHMA-04 Add Appliance', () => {
  test('TC-04-S1 takes the photo with the camera, enters the details and saves the appliance', async ({ page }) => {
    await openAddAppliance(page);
    await page.getByRole('button', { name: M.allowCamera }).click();
    await expect(page.getByRole('heading', { name: M.cameraTitle })).toBeVisible();
    await expect.poll(() => page.locator('video').evaluate((v: HTMLVideoElement) => v.videoWidth)).toBeGreaterThan(0);
    await page.getByRole('button', { name: M.takePicture }).click();
    await expect(page.getByAltText(M.photoPreview)).toBeVisible();
    await page.getByRole('button', { name: M.usePhoto }).click();
    await fillDetails(page, 'Kitchen dishwasher');
    const upload = page.waitForRequest((r) => r.url().endsWith('/api/appliances') && r.method() === 'POST');
    await page.getByRole('button', { name: M.save }).click();
    const request = await upload;
    expect(request.headers()['content-type']).toContain('multipart/form-data');
    await expect(page.getByRole('status')).toContainText(M.saved);
    const main = page.getByRole('main');
    await expect(main.getByRole('link', { name: M.createSchedule })).toBeVisible();
    await expect(main.getByRole('link', { name: M.diagnose })).toBeVisible();
    await expect(main.getByRole('link', { name: M.backToDashboard })).toBeVisible();
    await main.getByRole('link', { name: M.diagnose }).click();
    await expect(page.getByLabel('Appliance', { exact: true })).toHaveValue(/.+/);
    await expect(page.getByLabel('Appliance', { exact: true }).locator('option:checked')).toHaveText('Kitchen dishwasher (Example Appliance Co. EX-DW450)');
  });

  test('TC-04-S2 uploads a photo file instead of using the camera', async ({ page }) => {
    await openAddAppliance(page);
    await page.getByRole('button', { name: M.uploadInstead }).click();
    await page.getByLabel(M.photoFile).setInputFiles(path.join(files, 'rating-plate.jpg'));
    await expect(page.getByAltText(M.photoPreview)).toBeVisible();
    await fillDetails(page, 'Basement dishwasher');
    await page.getByRole('button', { name: M.save }).click();
    await expect(page.getByRole('status')).toContainText(M.saved);
    await page.getByRole('link', { name: M.backToDashboard }).click();
    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  });

  test('TC-04-S3 A.2/A.3: skips the picture and adds the appliance by name only', async ({ page }) => {
    await openAddAppliance(page);
    await page.getByRole('button', { name: M.skipPhoto }).click();
    await expect(page.getByText(M.noPhoto)).toBeVisible();
    await page.getByLabel('Name', { exact: true }).fill('Garage freezer');
    await page.getByRole('button', { name: M.save }).click();
    await expect(page.getByRole('status')).toContainText('Garage freezer');
  });

  test('TC-04-R1 E.1: a corrupt image is refused and a new image is requested', async ({ page }) => {
    await openAddAppliance(page);
    await page.getByRole('button', { name: M.uploadInstead }).click();
    await page.getByLabel(M.photoFile).setInputFiles(path.join(files, 'corrupt.jpg'));
    await page.getByLabel('Name', { exact: true }).fill('Dryer');
    await page.getByRole('button', { name: M.save }).click();
    await expect(page.getByRole('alert')).toHaveText(M.imageInvalid);
    await expect(page.getByLabel(M.photoFile)).toHaveAttribute('aria-invalid', 'true');
    // A new image is accepted.
    await page.getByLabel(M.photoFile).setInputFiles(path.join(files, 'rating-plate.jpg'));
    await page.getByRole('button', { name: M.save }).click();
    await expect(page.getByRole('status')).toContainText(M.saved);
  });

  test('TC-04-R2 E.1: an image smaller than 640 x 480 is refused', async ({ page }) => {
    await openAddAppliance(page);
    await page.getByRole('button', { name: M.uploadInstead }).click();
    await page.getByLabel(M.photoFile).setInputFiles(path.join(files, 'too-small.png'));
    await page.getByLabel('Name', { exact: true }).fill('Dryer');
    await page.getByRole('button', { name: M.save }).click();
    await expect(page.locator('#photo-error')).toHaveText(M.imageTooSmall);
  });

  test('TC-04-R3 refused camera consent offers the file upload; a blank name is highlighted', async ({ page }) => {
    await page.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
    });
    await openAddAppliance(page);
    await page.getByRole('button', { name: M.allowCamera }).click();
    await expect(page.getByText(M.cameraUnavailable)).toBeVisible();
    await expect(page.getByLabel(M.photoFile)).toBeVisible();
    await page.getByLabel('Warranty (months)').fill('700');
    await page.getByRole('button', { name: M.save }).click();
    await expect(page.locator('#name-error')).toHaveText(M.nameInvalid);
    await expect(page.locator('#warrantyMonths-error')).toHaveText(M.warrantyInvalid);
    await expect(page.getByLabel('Name', { exact: true })).toBeFocused();
  });
});

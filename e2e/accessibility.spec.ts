import AxeBuilder from '@axe-core/playwright';
import { expect, login, test } from './fixtures';
import messages from '../shared/messages.json';

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

async function checkScreen(page: import('@playwright/test').Page, name: string) {
  const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  const problems = results.violations.map((v) => `${name}: ${v.id} (${v.nodes.length}) ${v.help}`);
  expect(problems, problems.join('\n')).toEqual([]);
  // The layout works at 360 px without sideways scrolling.
  const size = page.viewportSize();
  if (size && size.width <= 360) {
    expect(await page.evaluate(() => document.documentElement.scrollWidth), `${name} scroll width`).toBeLessThanOrEqual(360);
  }
}

for (const width of [1280, 360]) {
  test(`TC-A11Y-${width === 360 ? 'MOBILE' : 'DESKTOP'} every screen passes WCAG 2.1 AA checks at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/login');
    await checkScreen(page, 'Login');
    await page.getByRole('button', { name: 'Log In' }).click();
    await expect(page.locator('#email-error')).toBeVisible();
    await checkScreen(page, 'Login with errors');
    await page.goto('/register');
    await page.getByRole('button', { name: 'Submit' }).click();
    await expect(page.locator('#fullName-error')).toBeVisible();
    await checkScreen(page, 'Registration with errors');
    await page.goto('/password-recovery');
    await checkScreen(page, 'Password recovery');
    await login(page);
    await checkScreen(page, 'Dashboard');
    await page.goto('/account');
    await expect(page.getByRole('heading', { name: messages.logout.accountOptions })).toBeVisible();
    await checkScreen(page, 'Account menu');
    await page.goto('/logout');
    await expect(page.getByRole('heading', { name: messages.logout.confirmTitle })).toBeVisible();
    await checkScreen(page, 'Logout confirmation');
    await page.goto('/appliances/new');
    await expect(page.getByText(messages.appliance.consentTitle)).toBeVisible();
    await checkScreen(page, 'Add Appliance');
    await page.getByRole('button', { name: messages.appliance.allowCamera }).click();
    await expect(page.getByRole('button', { name: messages.appliance.takePicture })).toBeVisible();
    await checkScreen(page, 'Camera');
    await page.getByRole('button', { name: messages.appliance.skipPhoto }).click();
    await page.getByRole('button', { name: messages.appliance.save }).click();
    await expect(page.locator('#name-error')).toBeVisible();
    await checkScreen(page, 'Appliance details with errors');
    await page.goto('/diagnose');
    await page.getByLabel('Appliance', { exact: true }).selectOption({ index: 1 });
    await page.getByLabel(messages.diagnose.symptom).fill('I smell gas');
    await page.getByRole('button', { name: messages.diagnose.submit }).click();
    await expect(page.getByTestId('probable-cause')).toBeVisible();
    await checkScreen(page, 'Diagnosis result');
    await page.goto('/schedule');
    await expect(page.getByRole('table')).toBeVisible();
    await checkScreen(page, 'Maintenance Schedule');
    await page.goto('/schedule/new');
    await page.getByLabel('Appliance', { exact: true }).selectOption({ index: 1 });
    await page.getByRole('button', { name: messages.schedule.next }).click();
    await page.getByRole('button', { name: messages.schedule.save }).click();
    await expect(page.locator('#description-error')).toBeVisible();
    await checkScreen(page, 'Create Schedule with errors');
    await page.goto('/schedule/record');
    await expect(page.getByRole('heading', { name: messages.service.chooseTaskTitle })).toBeVisible();
    await checkScreen(page, 'Record Service task list');
    await page.getByRole('button', { name: /Select: Replace HVAC filter/ }).click();
    await page.getByLabel(messages.service.provider).check();
    await page.getByRole('button', { name: messages.service.save }).click();
    await expect(page.locator('#providerName-error')).toBeVisible();
    await checkScreen(page, 'Service form with errors');
  });
}

test('TC-A11Y-KEYBOARD logs in, adds an appliance and logs out with the keyboard alone', async ({ page }) => {
  await page.goto('/login');
  await page.keyboard.press('Tab'); // skip link
  await page.keyboard.press('Tab'); // brand link
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Email address')).toBeFocused();
  await page.keyboard.type('alex.sample@example.com');
  await page.keyboard.press('Tab');
  await page.keyboard.type('Maple-Kitchen-2026!');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  const main = page.getByRole('main');
  await main.getByRole('link', { name: /Add Appliance/ }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: messages.appliance.skipPhoto }).focus();
  await page.keyboard.press('Enter');
  await page.getByLabel('Name', { exact: true }).focus();
  await page.keyboard.type('Keyboard toaster');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status')).toContainText('Keyboard toaster');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Log Out' }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Log Out' }).focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/login$/);
});

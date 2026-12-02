import { ALEX, SAM, expect, login, test } from './fixtures';
import messages from '../shared/messages.json';

const M = messages.login;

async function attempt(page: import('@playwright/test').Page, email: string, password: string) {
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Log In' }).click();
}

test.describe('AHMA-02 Log In', () => {
  test('TC-02-S1 logs in with valid credentials and shows the Dashboard', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/login$/); // Login is the start screen.
    const started = Date.now();
    await login(page);
    expect(Date.now() - started).toBeLessThan(5000);
    await expect(page.getByText('Welcome, Alex Sample.')).toBeVisible();
    for (const item of ['Add Appliance', 'Diagnose Appliance', 'Maintenance Schedule']) {
      await expect(page.getByRole('main').getByRole('link', { name: new RegExp(item) })).toBeVisible();
    }
    await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /Account/ })).toBeVisible();
  });

  test('TC-02-S2 logs in with the email in another case; an account with two-factor selected logs in the same way', async ({ page }) => {
    await page.goto('/login');
    await attempt(page, SAM.email.toUpperCase(), SAM.password);
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByText('Welcome, Sam Example.')).toBeVisible();
  });

  test('TC-02-R1 E.1: blank fields and an invalid email format are highlighted', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: 'Log In' }).click();
    await expect(page.locator('#email-error')).toHaveText(M.emailRequired);
    await expect(page.locator('#password-error')).toHaveText(M.passwordRequired);
    await expect(page.getByLabel('Email address')).toHaveAttribute('aria-invalid', 'true');
    await attempt(page, 'alex.sample.example.com', ALEX.password);
    await expect(page.locator('#email-error')).toHaveText(M.emailInvalid);
    await expect(page).toHaveURL(/\/login$/);
  });

  test('TC-02-R2 E.2: a wrong password or an unknown email shows one generic message', async ({ page }) => {
    await page.goto('/login');
    await attempt(page, ALEX.email, 'Wrong-Password-000');
    await expect(page.getByRole('alert')).toHaveText('Invalid email or password.');
    await attempt(page, 'nobody@example.com', ALEX.password);
    await expect(page.getByRole('alert')).toHaveText('Invalid email or password.');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('TC-02-R3 E.3: the fifth failure locks the account; the correct password is then refused', async ({ page }) => {
    await page.goto('/login');
    for (let i = 0; i < 4; i++) {
      await attempt(page, ALEX.email, `Wrong-Password-00${i}`);
      await expect(page.getByRole('alert')).toHaveText('Invalid email or password.');
    }
    await attempt(page, ALEX.email, 'Wrong-Password-005');
    await expect(page.getByRole('alert')).toHaveText(M.locked);
    await attempt(page, ALEX.email, ALEX.password);
    await expect(page.getByRole('alert')).toHaveText(M.locked);
    await expect(page).toHaveURL(/\/login$/);
  });
});

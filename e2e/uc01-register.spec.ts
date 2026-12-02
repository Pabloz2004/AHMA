import { ALEX, expect, login, test } from './fixtures';
import messages from '../shared/messages.json';

const M = messages.register;

async function openRegistration(page: import('@playwright/test').Page) {
  await page.goto('/login');
  await page.getByRole('link', { name: 'Create Account' }).click();
  await expect(page).toHaveURL(/\/register$/);
  await expect(page.getByRole('heading', { name: 'Create Account' })).toBeVisible();
}

async function fill(page: import('@playwright/test').Page, values: { fullName: string; email: string; password: string; confirm: string }) {
  await page.getByLabel('Full name').fill(values.fullName);
  await page.getByLabel('Email address').fill(values.email);
  await page.getByLabel('Password', { exact: true }).fill(values.password);
  await page.getByLabel('Confirm password').fill(values.confirm);
}

test.describe('AHMA-01 Register Personal Account', () => {
  test('TC-01-S1 registers a new account, shows the confirmation and the login page', async ({ page }) => {
    await openRegistration(page);
    // The form has exactly four text fields and two checkboxes.
    await expect(page.locator('form input:not([type=checkbox])')).toHaveCount(4);
    await expect(page.locator('form input[type=checkbox]')).toHaveCount(2);
    await fill(page, { fullName: 'Jamie Tester', email: 'jamie.tester@example.com', password: 'Correct-Horse-Battery-9', confirm: 'Correct-Horse-Battery-9' });
    await page.getByLabel('I accept the terms of use').check();
    await page.getByRole('button', { name: 'Submit' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByText(M.success)).toBeVisible();
    await expect(page.getByText(M.twoFactorNotice)).toHaveCount(0);
    await login(page, { name: 'Jamie Tester', email: 'jamie.tester@example.com', password: 'Correct-Horse-Battery-9' });
    await expect(page.getByText('Welcome, Jamie Tester.')).toBeVisible();
  });

  test('TC-01-S2 registers with two-factor selected: the confirmation says it is not part of this version', async ({ page }) => {
    await openRegistration(page);
    await fill(page, { fullName: 'Robin Demo', email: 'Robin.Demo@Example.com', password: 'Lighthouse-Granite-44', confirm: 'Lighthouse-Granite-44' });
    await page.getByLabel('Enable two-factor authentication').check();
    await page.getByLabel('I accept the terms of use').check();
    await page.getByRole('button', { name: 'Submit' }).click();
    await expect(page.getByText(`${M.success} ${M.twoFactorNotice}`)).toBeVisible();
    // The email is compared without regard to case.
    await login(page, { name: 'Robin Demo', email: 'robin.demo@example.com', password: 'Lighthouse-Granite-44' });
  });

  test('TC-01-S3 A.1: Decline cancels the registration and returns to the login page', async ({ page }) => {
    await openRegistration(page);
    await page.getByLabel('Full name').fill('Someone');
    await page.getByRole('button', { name: 'Decline' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByText(M.declined)).toBeVisible();
  });

  test('TC-01-R1 E.1: an email already registered is refused and password recovery is offered', async ({ page }) => {
    await openRegistration(page);
    await fill(page, { fullName: 'Another Alex', email: ALEX.email.toUpperCase(), password: 'Correct-Horse-Battery-9', confirm: 'Correct-Horse-Battery-9' });
    await page.getByLabel('I accept the terms of use').check();
    await page.getByRole('button', { name: 'Submit' }).click();
    await expect(page.getByRole('alert')).toContainText(M.emailTaken);
    await expect(page.getByLabel('Email address')).toHaveAttribute('aria-invalid', 'true');
    await expect(page).toHaveURL(/\/register$/);
    await page.getByRole('link', { name: M.passwordRecoveryLink }).click();
    await expect(page.getByText(messages.recovery.body)).toBeVisible();
  });

  test('TC-01-R2 E.2: a common password is refused with the policy, and every broken rule is shown next to its field', async ({ page }) => {
    await openRegistration(page);
    await fill(page, { fullName: 'Jamie Tester', email: 'jamie.tester@example.com', password: 'password1234', confirm: 'password1234' });
    await page.getByLabel('I accept the terms of use').check();
    await page.getByRole('button', { name: 'Submit' }).click();
    await expect(page.locator('#password-error')).toHaveText(M.passwordCommon);
    await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute('aria-invalid', 'true');
    // Several rules at once: blank name, bad email, short password, mismatch, no terms.
    await fill(page, { fullName: '', email: 'not-an-email', password: 'short', confirm: 'other' });
    await page.getByLabel('I accept the terms of use').uncheck();
    await page.getByRole('button', { name: 'Submit' }).click();
    await expect(page.locator('#fullName-error')).toHaveText(M.fullNameInvalid);
    await expect(page.locator('#email-error')).toHaveText(M.emailInvalid);
    await expect(page.locator('#password-error')).toHaveText(M.passwordPolicy);
    await expect(page.locator('#passwordConfirm-error')).toHaveText(M.passwordMismatch);
    await expect(page.locator('#termsAccepted-error')).toHaveText(M.termsRequired);
    await expect(page).toHaveURL(/\/register$/);
  });

  test('TC-01-R3 an unsubmitted form expires after 30 minutes of inactivity: it is cleared and Login is shown', async ({ page }) => {
    await page.clock.install();
    await openRegistration(page);
    await page.getByLabel('Full name').fill('Slow Typist');
    await page.clock.runFor(29 * 60_000);
    await page.getByLabel('Email address').fill('slow.typist@example.com'); // typing restarts the 30 minutes
    await page.clock.runFor(29 * 60_000);
    await expect(page).toHaveURL(/\/register$/);
    await page.clock.runFor(2 * 60_000);
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByText(M.expired)).toBeVisible();
    await page.getByRole('link', { name: 'Create Account' }).click();
    await expect(page.getByLabel('Full name')).toHaveValue('');
  });
});

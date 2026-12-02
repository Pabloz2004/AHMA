import { expect, login, sqlOnTestDatabase, test } from './fixtures';
import messages from '../shared/messages.json';

const M = messages.logout;

test.describe('AHMA-03 Log Out', () => {
  test('TC-03-S1 A.2: Log Out in the navigation bar takes two clicks; Back cannot reopen a protected screen', async ({ page }) => {
    await login(page);
    await page.getByRole('link', { name: 'Maintenance Schedule' }).first().click();
    await expect(page.getByRole('heading', { name: 'Maintenance Schedule' })).toBeVisible();
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Log Out' }).click(); // click 1
    await expect(page.getByRole('heading', { name: M.confirmTitle })).toBeVisible();
    await page.getByRole('button', { name: 'Log Out' }).click(); // click 2
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByText(messages.login.loggedOut)).toBeVisible();
    const cookies = await page.context().cookies();
    expect(cookies.find((c) => c.name === 'ahma_sid')).toBeUndefined();
    await page.goBack();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { name: 'Log In' })).toBeVisible();
    await page.goto('/schedule');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('TC-03-S2 the account menu shows the account options; Log Out asks for confirmation; Cancel returns', async ({ page }) => {
    await login(page);
    await page.getByRole('link', { name: 'Diagnose Appliance' }).first().click();
    await expect(page.getByRole('heading', { name: 'Diagnose Appliance' })).toBeVisible();
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /Account/ }).click();
    await expect(page.getByRole('heading', { name: M.accountOptions })).toBeVisible();
    await expect(page.getByText('alex.sample@example.com')).toBeVisible();
    await page.getByRole('button', { name: 'Log Out' }).click();
    await expect(page.getByRole('heading', { name: M.confirmTitle })).toBeVisible();
    // A.1: Cancel returns to the screen the homeowner was on.
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('heading', { name: 'Diagnose Appliance' })).toBeVisible();
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /Account/ }).click();
    await page.getByRole('button', { name: 'Log Out' }).click();
    await page.getByRole('button', { name: 'Log Out' }).click();
    await expect(page.getByText(messages.login.loggedOut)).toBeVisible();
  });

  test('TC-03-S3 A.2: Log Out from the mobile menu at 360 px', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await login(page);
    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('navigation', { name: 'Mobile' }).getByRole('link', { name: 'Log Out' }).click();
    await page.getByRole('button', { name: 'Log Out' }).click();
    await expect(page).toHaveURL(/\/login$/);
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(width).toBeLessThanOrEqual(360);
  });

  test('TC-03-R1 E.1: an expired session shows the login screen with the session-expired message', async ({ page }) => {
    await login(page);
    await sqlOnTestDatabase(`UPDATE session SET created_at = now() - interval '16 minutes', expires_at = now() - interval '1 minute'`);
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Log Out' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByText(messages.login.sessionExpired)).toBeVisible();
  });

  test('TC-03-R2 E.2: when the server cannot be reached, an error with Retry is shown and Retry logs out', async ({ page }) => {
    await login(page);
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Log Out' }).click();
    await page.route('**/api/logout', (route) => route.abort('connectionrefused'));
    await page.getByRole('button', { name: 'Log Out' }).click();
    await expect(page.getByTestId('server-notice')).toContainText(messages.app.serverUnreachable);
    await expect(page.getByRole('heading', { name: M.confirmTitle })).toBeVisible();
    await page.unroute('**/api/logout');
    await page.getByRole('link', { name: 'Retry' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByText(messages.login.loggedOut)).toBeVisible();
  });
});

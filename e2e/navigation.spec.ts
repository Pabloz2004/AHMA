// Every protected screen is mounted exactly once per navigation, after its session check:
// nothing the homeowner does right after a navigation is lost.
import { expect, login, test } from './fixtures';
import messages from '../shared/messages.json';

/** Starts counting, in the page, how often a heading with this text is added to and removed from the page. */
async function watchHeading(page: import('@playwright/test').Page, text: string) {
  await page.evaluate((heading) => {
    const w = window as unknown as { __mounts: number; __unmounts: number; __observer?: MutationObserver };
    w.__observer?.disconnect();
    w.__mounts = 0;
    w.__unmounts = 0;
    const has = (node: Node) =>
      node instanceof Element &&
      [node, ...Array.from(node.querySelectorAll('h1'))].some((el) => el.tagName === 'H1' && el.textContent === heading);
    w.__observer = new MutationObserver((records) => {
      for (const record of records) {
        record.addedNodes.forEach((node) => { if (has(node)) w.__mounts += 1; });
        record.removedNodes.forEach((node) => { if (has(node)) w.__unmounts += 1; });
      }
    });
    w.__observer.observe(document.body, { childList: true, subtree: true });
  }, text);
}

async function counts(page: import('@playwright/test').Page) {
  return page.evaluate(() => {
    const w = window as unknown as { __mounts: number; __unmounts: number };
    return { mounts: w.__mounts, unmounts: w.__unmounts };
  });
}

test('TC-NAV-01 each protected screen is mounted once per navigation and never removed after it appears', async ({ page }) => {
  await login(page);
  const nav = page.getByRole('navigation', { name: 'Main' });
  for (const [link, heading] of [
    ['Add Appliance', 'Add Appliance'],
    ['Diagnose Appliance', 'Diagnose Appliance'],
    ['Maintenance Schedule', 'Maintenance Schedule'],
    ['Dashboard', 'Dashboard'],
  ] as const) {
    await watchHeading(page, heading);
    await nav.getByRole('link', { name: link, exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
    await page.waitForTimeout(700);
    expect(await counts(page), heading).toEqual({ mounts: 1, unmounts: 0 });
  }
});

test('TC-NAV-02 an action right after a navigation is kept', async ({ page }) => {
  await login(page);
  await page.getByRole('main').getByRole('link', { name: /Add Appliance/ }).click();
  await page.getByRole('button', { name: messages.appliance.skipPhoto }).click();
  const name = page.getByLabel('Name', { exact: true });
  await name.fill('Typed at once');
  await page.waitForTimeout(700);
  await expect(name).toHaveValue('Typed at once');
});

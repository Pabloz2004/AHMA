// Shared E2E helpers: the database is reset before every test case (testing chapter rule).
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test as base, expect, type Page } from '@playwright/test';
import dotenv from 'dotenv';
import pg from 'pg';

const root = path.resolve(__dirname, '..');

export function resetDatabase(): void {
  execFileSync(process.execPath, [path.join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'server/db/reset.ts', '--test'], {
    cwd: root,
    stdio: 'pipe',
  });
}

/** Runs SQL on the test database (for example to simulate an expired session). */
export async function sqlOnTestDatabase(statement: string): Promise<void> {
  const env = dotenv.parse(readFileSync(path.join(root, '.env')));
  const client = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL ?? env.TEST_DATABASE_URL });
  await client.connect();
  try {
    await client.query(statement);
  } finally {
    await client.end();
  }
}

export const test = base.extend<{ resetData: void }>({
  resetData: [
    async ({}, use) => {
      resetDatabase();
      await use();
    },
    { auto: true },
  ],
});

export { expect };

export const ALEX = { name: 'Alex Sample', email: 'alex.sample@example.com', password: 'Maple-Kitchen-2026!' };
export const SAM = { name: 'Sam Example', email: 'sam.example@example.com', password: 'Harbor-Lantern-7319' };

export async function login(page: Page, who = ALEX): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Email address').fill(who.email);
  await page.getByLabel('Password', { exact: true }).fill(who.password);
  await page.getByRole('button', { name: 'Log In' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
}

/** Today and other dates in the browser's time zone, as YYYY-MM-DD. */
export function isoDate(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function displayDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${m}/${d}/${y}`;
}

export const files = path.join(__dirname, 'files');

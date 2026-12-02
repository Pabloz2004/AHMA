// npm run test:e2e — builds the web client and runs the end-to-end tests in Chromium.
// npm run screenshots — the same, but only takes the screenshots for docs/screenshots.
// Playwright starts the AI service (stub mode) and the API on the test database, and stops them at the end.
import { npm, requireEnvFile, requireVenv, run } from './lib.mjs';

requireEnvFile();
requireVenv();
const screenshots = process.argv.includes('--screenshots');
const extra = process.argv.slice(2).filter((arg) => arg !== '--screenshots');
if ((await run(npm, ['run', 'build', '--silent', '--workspace', 'client'])) !== 0) process.exit(1);
const args = ['playwright', 'test', ...extra, `--project=${screenshots ? 'screenshots' : 'e2e'}`];
process.exit(await run(process.platform === 'win32' ? 'npx.cmd' : 'npx', args));

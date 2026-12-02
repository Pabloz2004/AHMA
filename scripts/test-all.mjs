// npm test — runs every kind of test, one after the other, then writes docs/test-results.md:
// type checks, unit tests (fake RepositoryInterface), API tests (test database), AI service
// tests (Python), and end-to-end tests in Chromium.
import { rmSync } from 'node:fs';
import path from 'node:path';
import { npm, requireEnvFile, requireVenv, root, run } from './lib.mjs';

requireEnvFile();
requireVenv();
rmSync(path.join(root, '.test-output'), { recursive: true, force: true });

const steps = [
  ['Type check', npm, ['run', 'typecheck', '--silent']],
  ['Unit tests', npm, ['run', 'test:unit', '--silent']],
  ['API tests', npm, ['run', 'test:api', '--silent']],
  ['AI service tests', process.execPath, [path.join('scripts', 'test-ai.mjs')]],
  ['End-to-end tests', process.execPath, [path.join('scripts', 'test-e2e.mjs')]],
];

const summary = [];
for (const [name, command, args] of steps) {
  console.log(`\n===== ${name} =====`);
  const code = await run(command, args);
  summary.push([name, code === 0 ? 'passed' : 'FAILED']);
}

await run(process.execPath, [path.join('scripts', 'test-report.mjs')]);
console.log('\n===== Summary =====');
for (const [name, result] of summary) console.log(`${name.padEnd(20)} ${result}`);
process.exit(summary.every(([, result]) => result === 'passed') ? 0 : 1);

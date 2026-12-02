// npm run setup — installs everything: Node packages, the Python environment of the AI service,
// and .env (created from .env.example with a random cookie secret when it is missing).
import { randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { npm, root, run, systemPython, venvPython } from './lib.mjs';

const [major] = process.versions.node.split('.').map(Number);
if (major < 22) {
  console.error(`Node.js 22 or later is required (found ${process.versions.node}).`);
  process.exit(1);
}

console.log('1/3 Installing Node.js packages (npm install)...');
if ((await run(npm, ['install', '--no-audit', '--no-fund'])) !== 0) process.exit(1);

console.log('2/3 Creating the Python environment of the AI service (ai-service/.venv)...');
if (!existsSync(venvPython())) {
  const python = systemPython();
  if (!python) {
    console.error('Python 3.10 or later was not found. Install it from https://www.python.org/ and run npm run setup again.');
    process.exit(1);
  }
  if ((await run(python.command, [...python.args, '-m', 'venv', path.join('ai-service', '.venv')], { shell: false })) !== 0) {
    process.exit(1);
  }
}
const pip = [venvPython(), ['-m', 'pip', 'install', '--disable-pip-version-check', '-q', '-r', path.join('ai-service', 'requirements.txt')]];
if ((await run(pip[0], pip[1], { shell: false })) !== 0) process.exit(1);

console.log('3/3 Preparing .env...');
const envFile = path.join(root, '.env');
if (existsSync(envFile)) {
  console.log('    .env already exists: left unchanged.');
} else {
  copyFileSync(path.join(root, '.env.example'), envFile);
  const secret = randomBytes(32).toString('hex');
  writeFileSync(envFile, readFileSync(envFile, 'utf8').replace('replace-with-a-long-random-secret', secret));
  console.log('    .env created with a random COOKIE_SECRET.');
  console.log('    Edit DATABASE_URL and TEST_DATABASE_URL in .env to match your PostgreSQL user and password.');
}

console.log('\nSetup finished. Next: create the databases (see README), then run npm run db:reset and npm run dev.');

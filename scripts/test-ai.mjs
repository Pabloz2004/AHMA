// npm run test:ai — the Python AI service tests (stub table, HTTP endpoint, live mode with a mocked provider).
import path from 'node:path';
import { requireVenv, root, run, venvPython } from './lib.mjs';

requireVenv();
const output = path.join(root, '.test-output', 'ai.json');
process.exit(await run(venvPython(), ['-I', path.join('ai-service', 'tests', 'run_tests.py'), output], { shell: false }));

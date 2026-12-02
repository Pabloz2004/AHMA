// npm run test:ai — the Python AI service tests (stub table, HTTP endpoint, live mode with a mocked provider).
import { requireVenv, run, venvPython } from './lib.mjs';

requireVenv();
process.exit(await run(venvPython(), ['-I', '-m', 'unittest', 'discover', '-s', 'ai-service/tests', '-v'], { shell: false }));

// npm start — builds the web client and serves everything from the API server on one port
// (http://localhost:3000 by default), with the AI service beside it. No file watching.
import path from 'node:path';
import { npm, requireEnvFile, requireVenv, run, start, stop, venvPython } from './lib.mjs';

requireEnvFile();
requireVenv();
if ((await run(npm, ['run', 'build', '--silent', '--workspace', 'client'])) !== 0) process.exit(1);

const children = [
  start('ai', venvPython(), [path.join('ai-service', 'service.py')], { shell: false }),
  start('api', npm, ['run', 'start', '--silent', '--workspace', 'server']),
];
let stopping = false;
function stopAll(code = 0) {
  if (stopping) return;
  stopping = true;
  children.forEach(stop);
  setTimeout(() => process.exit(code), 500);
}
process.on('SIGINT', () => stopAll(0));
process.on('SIGTERM', () => stopAll(0));
children.forEach((child) => child.on('exit', (code) => { if (!stopping && code) stopAll(code); }));

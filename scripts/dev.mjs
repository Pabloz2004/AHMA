// npm run dev — starts the AI service, the API (with reload) and the web client (Vite) together.
import { npm, requireEnvFile, requireVenv, start, stop, venvPython } from './lib.mjs';
import path from 'node:path';

requireEnvFile();
requireVenv();

const children = [
  start('ai', venvPython(), [path.join('ai-service', 'service.py')], { shell: false }),
  start('api', npm, ['run', 'dev', '--silent', '--workspace', 'server']),
  start('web', npm, ['run', 'dev', '--silent', '--workspace', 'client']),
];
console.log('Starting AHMA... open http://localhost:5173 when the [web] line says it is ready. Press Ctrl+C to stop.');

let stopping = false;
function stopAll(code = 0) {
  if (stopping) return;
  stopping = true;
  children.forEach(stop);
  setTimeout(() => process.exit(code), 500);
}
process.on('SIGINT', () => stopAll(0));
process.on('SIGTERM', () => stopAll(0));
children.forEach((child) => child.on('exit', (code) => { if (!stopping && code) { console.error('A process stopped; stopping the others.'); stopAll(code); } }));

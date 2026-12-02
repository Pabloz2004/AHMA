// Small helpers shared by the setup, run and test scripts (Node.js only, so they work on
// macOS, Windows and Linux).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const isWindows = process.platform === 'win32';
export const npm = isWindows ? 'npm.cmd' : 'npm';

/** The Python interpreter of the AI service's virtual environment. */
export function venvPython() {
  return isWindows
    ? path.join(root, 'ai-service', '.venv', 'Scripts', 'python.exe')
    : path.join(root, 'ai-service', '.venv', 'bin', 'python');
}

/** A system Python 3 to create the virtual environment with. */
export function systemPython() {
  const candidates = isWindows ? [['py', ['-3']], ['python', []], ['python3', []]] : [['python3', []], ['python', []]];
  for (const [command, args] of candidates) {
    const result = spawnSync(command, [...args, '--version'], { encoding: 'utf8', shell: false });
    if (result.status === 0 && /Python 3\.(\d+)/.test(result.stdout + result.stderr)) {
      const minor = Number(/Python 3\.(\d+)/.exec(result.stdout + result.stderr)[1]);
      if (minor >= 10) return { command, args };
    }
  }
  return null;
}

/** Runs a command and waits for it; returns its exit code. */
export function run(command, args, options = {}) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd: root, stdio: 'inherit', shell: isWindows, ...options });
    child.on('exit', (code) => resolve(code ?? 1));
    child.on('error', () => resolve(1));
  });
}

/** Starts a long-running process whose output lines get a prefix. */
export function start(name, command, args, options = {}) {
  // On macOS and Linux each process gets its own process group, so stop() also stops its children
  // (npm starts the real server as a grandchild).
  const child = spawn(command, args, { cwd: root, shell: isWindows, stdio: ['ignore', 'pipe', 'pipe'], detached: !isWindows, ...options });
  const prefix = (chunk) =>
    chunk
      .toString()
      .split(/\r?\n/)
      .filter((line) => line.trim() !== '')
      .map((line) => `[${name}] ${line}`)
      .join('\n') + '\n';
  child.stdout?.on('data', (chunk) => process.stdout.write(prefix(chunk)));
  child.stderr?.on('data', (chunk) => process.stderr.write(prefix(chunk)));
  return child;
}

/** Stops a process started with start() (and its children on Windows). */
export function stop(child) {
  if (!child || child.exitCode !== null) return;
  if (isWindows) {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F']);
    return;
  }
  try {
    process.kill(-child.pid, 'SIGTERM');
  } catch {
    child.kill('SIGTERM');
  }
}

export function requireVenv() {
  if (!existsSync(venvPython())) {
    console.error('The Python environment is missing. Run: npm run setup');
    process.exit(1);
  }
}

export function requireEnvFile() {
  if (!existsSync(path.join(root, '.env'))) {
    console.error('The .env file is missing. Run: npm run setup');
    process.exit(1);
  }
}

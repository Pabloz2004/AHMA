// Authentication event log: login success, login failure, lockout and logout, with time and result.
// Never logs a password. Writes one JSON line per event to logs/auth.log and to the console.
import { appendFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { config, repoRoot } from '../config/config';

export type AuthEvent = 'LOGIN_SUCCESS' | 'LOGIN_FAILURE' | 'LOCKOUT' | 'LOGOUT';

const logDir = path.join(repoRoot, 'logs');
const logFile = path.join(logDir, config.isTest ? 'auth-test.log' : 'auth.log');

export const authLog = {
  /** Events kept in memory for tests. */
  recent: [] as Array<{ time: string; event: AuthEvent; result: string; subject: string }>,

  record(event: AuthEvent, result: string, subject: string): void {
    const entry = { time: new Date().toISOString(), event, result, subject };
    authLog.recent.push(entry);
    if (authLog.recent.length > 200) authLog.recent.shift();
    const line = JSON.stringify(entry);
    if (!config.isTest) console.log(`[auth] ${line}`);
    mkdir(logDir, { recursive: true })
      .then(() => appendFile(logFile, line + '\n'))
      .catch(() => undefined);
  },
};

/** Masks an email for the log: a***@example.com. */
export function maskEmail(email: string): string {
  const [name, domain] = email.split('@');
  if (!domain) return '***';
  return `${name.slice(0, 1)}***@${domain}`;
}

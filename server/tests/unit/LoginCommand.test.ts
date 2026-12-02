import { afterEach, describe, expect, it } from 'vitest';
import { clock } from '../../src/applogic/clock';
import { LoginCommand } from '../../src/applogic/LoginCommand';
import { authLog } from '../../src/applogic/authLog';
import { createPasswordHash } from '../../src/applogic/passwordHasher';
import { MSG } from '../../src/config/rules';
import { FakeRepository } from '../helpers/fakeRepository';

const EMAIL = 'alex.sample@example.com';
const PASSWORD = 'Maple-Kitchen-2026!';
const hash = createPasswordHash(PASSWORD);

async function setup() {
  const repo = new FakeRepository();
  const homeowner = repo.addHomeowner({ email: EMAIL, passwordHash: await hash });
  return { repo, homeowner };
}

async function login(repo: FakeRepository, email: string, password: string) {
  const command = new LoginCommand(email, password, repo);
  const ok = await command.execute();
  return { ok, command };
}

afterEach(() => {
  clock.now = () => new Date();
});

describe('LoginCommand (AHMA-02)', () => {
  it('UT-02-01 logs in: session active for 15 minutes, count reset, login recorded, sessionId kept', async () => {
    const { repo, homeowner } = await setup();
    homeowner.failedLoginCount = 3;
    const now = new Date('2026-12-02T15:00:00Z');
    clock.now = () => now;
    const { ok, command } = await login(repo, 'Alex.Sample@EXAMPLE.com', PASSWORD);
    expect(ok).toBe(true);
    expect(repo.sessions).toHaveLength(1);
    const session = repo.sessions[0];
    expect(command.getSessionId()).toBe(session.sessionId);
    expect(session.state).toBe('active');
    expect(session.expiresAt.getTime() - session.createdAt.getTime()).toBe(15 * 60_000);
    expect(homeowner.failedLoginCount).toBe(0);
    expect(homeowner.lastLoginAt).toEqual(now);
    expect(authLog.recent.at(-1)?.event).toBe('LOGIN_SUCCESS');
  });

  it('UT-02-02 E.1: blank fields and an invalid email format are highlighted', async () => {
    const { repo } = await setup();
    const blank = await login(repo, '', '');
    expect(blank.ok).toBe(false);
    expect(blank.command.getFieldErrors()).toEqual({ email: MSG.login.emailRequired, password: MSG.login.passwordRequired });
    const format = await login(repo, 'not-an-email', PASSWORD);
    expect(format.command.getFieldErrors().email).toBe(MSG.login.emailInvalid);
    expect(repo.calls).not.toContain('getPasswordHash');
  });

  it('UT-02-03 E.2: a wrong password gets the generic message and adds 1 to the count', async () => {
    const { repo, homeowner } = await setup();
    const { ok, command } = await login(repo, EMAIL, 'Wrong-Password-123');
    expect(ok).toBe(false);
    expect(command.getErrorMessage()).toBe(MSG.login.invalidCredentials);
    expect(command.getSessionId()).toBe('');
    expect(homeowner.failedLoginCount).toBe(1);
    expect(repo.sessions).toHaveLength(0);
  });

  it('UT-02-04 E.2: an unknown email gets the same generic message', async () => {
    const { repo } = await setup();
    const { ok, command } = await login(repo, 'nobody@example.com', PASSWORD);
    expect(ok).toBe(false);
    expect(command.getErrorCode()).toBe('INVALID_CREDENTIALS');
    expect(command.getErrorMessage()).toBe(MSG.login.invalidCredentials);
  });

  it('UT-02-05 E.3: the fifth consecutive failure locks the account for 15 minutes', async () => {
    const { repo, homeowner } = await setup();
    const now = new Date('2026-12-02T15:00:00Z');
    clock.now = () => now;
    for (let i = 1; i <= 4; i++) {
      const { command } = await login(repo, EMAIL, 'Wrong-Password-123');
      expect(command.getErrorCode()).toBe('INVALID_CREDENTIALS');
      expect(homeowner.failedLoginCount).toBe(i);
    }
    const fifth = await login(repo, EMAIL, 'Wrong-Password-123');
    expect(fifth.command.getErrorCode()).toBe('ACCOUNT_LOCKED');
    expect(fifth.command.getErrorMessage()).toBe(MSG.login.locked);
    expect(homeowner.failedLoginCount).toBe(5);
    expect(homeowner.lockedUntil?.getTime()).toBe(now.getTime() + 15 * 60_000);
    expect(authLog.recent.some((e) => e.event === 'LOCKOUT')).toBe(true);
  });

  it('UT-02-06 E.3: while locked, the correct password is refused and the count never goes above 5', async () => {
    const { repo, homeowner } = await setup();
    const now = new Date('2026-12-02T15:00:00Z');
    clock.now = () => now;
    homeowner.failedLoginCount = 5;
    homeowner.lockedUntil = new Date(now.getTime() + 10 * 60_000);
    const correct = await login(repo, EMAIL, PASSWORD);
    expect(correct.ok).toBe(false);
    expect(correct.command.getErrorMessage()).toBe(MSG.login.locked);
    const wrong = await login(repo, EMAIL, 'Wrong-Password-123');
    expect(wrong.command.getErrorCode()).toBe('ACCOUNT_LOCKED');
    expect(homeowner.failedLoginCount).toBe(5);
    expect(repo.sessions).toHaveLength(0);
  });

  it('UT-02-07 E.3: after the lock expires the count starts again from 0', async () => {
    const { repo, homeowner } = await setup();
    const now = new Date('2026-12-02T15:00:00Z');
    clock.now = () => now;
    homeowner.failedLoginCount = 5;
    homeowner.lockedUntil = new Date(now.getTime() - 1000);
    const wrong = await login(repo, EMAIL, 'Wrong-Password-123');
    expect(wrong.command.getErrorCode()).toBe('INVALID_CREDENTIALS');
    expect(homeowner.failedLoginCount).toBe(1);
    expect(homeowner.lockedUntil).toBeNull();
    const correct = await login(repo, EMAIL, PASSWORD);
    expect(correct.ok).toBe(true);
    expect(homeowner.failedLoginCount).toBe(0);
  });

  it('UT-02-08 the lock ends exactly 15 minutes after the fifth failure', async () => {
    const { repo } = await setup();
    const start = new Date('2026-12-02T15:00:00Z').getTime();
    clock.now = () => new Date(start);
    for (let i = 0; i < 5; i++) await login(repo, EMAIL, 'Wrong-Password-123');
    clock.now = () => new Date(start + 15 * 60_000 - 1);
    expect((await login(repo, EMAIL, PASSWORD)).command.getErrorCode()).toBe('ACCOUNT_LOCKED');
    clock.now = () => new Date(start + 15 * 60_000);
    expect((await login(repo, EMAIL, PASSWORD)).ok).toBe(true);
  });

  it('UT-02-09 a successful login resets the count, so failures must be consecutive', async () => {
    const { repo, homeowner } = await setup();
    for (let i = 0; i < 4; i++) await login(repo, EMAIL, 'Wrong-Password-123');
    expect((await login(repo, EMAIL, PASSWORD)).ok).toBe(true);
    expect(homeowner.failedLoginCount).toBe(0);
    const again = await login(repo, EMAIL, 'Wrong-Password-123');
    expect(again.command.getErrorCode()).toBe('INVALID_CREDENTIALS');
  });

  it('UT-02-10 E.4: a database error creates no session', async () => {
    const { repo } = await setup();
    repo.failOn.add('recordLogin');
    const { ok, command } = await login(repo, EMAIL, PASSWORD);
    expect(ok).toBe(false);
    expect(command.getErrorCode()).toBe('SERVER_ERROR');
    expect(command.getErrorMessage()).toBe(MSG.login.serverError);
    expect(command.getSessionId()).toBe('');
    expect(repo.sessions.every((s) => s.state === 'ended')).toBe(true);
    const repo2 = (await setup()).repo;
    repo2.failOn.add('createSession');
    expect((await login(repo2, EMAIL, PASSWORD)).command.getErrorCode()).toBe('SERVER_ERROR');
    expect(repo2.sessions).toHaveLength(0);
  });

  it('UT-02-11 an account with two-factor selected logs in the same way', async () => {
    const repo = new FakeRepository();
    repo.addHomeowner({ email: EMAIL, passwordHash: await hash, twoFactorEnabled: true });
    expect((await login(repo, EMAIL, PASSWORD)).ok).toBe(true);
  });

  it('UT-02-12 the authentication log never contains the password', async () => {
    const { repo } = await setup();
    await login(repo, EMAIL, 'Wrong-Password-123');
    await login(repo, EMAIL, PASSWORD);
    const text = JSON.stringify(authLog.recent);
    expect(text).not.toContain(PASSWORD);
    expect(text).not.toContain('Wrong-Password-123');
  });
});

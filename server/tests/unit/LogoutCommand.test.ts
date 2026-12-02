import { describe, expect, it } from 'vitest';
import { LogoutCommand } from '../../src/applogic/LogoutCommand';
import { MSG } from '../../src/config/rules';
import { FakeRepository, USER_A } from '../helpers/fakeRepository';

function withSession(expiresInMs: number) {
  const repo = new FakeRepository();
  const now = Date.now();
  repo.sessions.push({ sessionId: 'c0000000-0000-4000-8000-000000000001', userId: USER_A, createdAt: new Date(now - 1000), expiresAt: new Date(now + expiresInMs), state: 'active' });
  return repo;
}

describe('LogoutCommand (AHMA-03)', () => {
  it('UT-03-01 ends an active session (state ended)', async () => {
    const repo = withSession(60_000);
    const command = new LogoutCommand('c0000000-0000-4000-8000-000000000001', repo);
    expect(await command.execute()).toBe(true);
    expect(repo.sessions[0].state).toBe('ended');
  });

  it('UT-03-02 E.1: an expired session gives the session-expired message', async () => {
    const repo = withSession(-1000);
    const command = new LogoutCommand('c0000000-0000-4000-8000-000000000001', repo);
    expect(await command.execute()).toBe(false);
    expect(command.getErrorCode()).toBe('SESSION_EXPIRED');
    expect(command.getErrorMessage()).toBe(MSG.login.sessionExpired);
  });

  it('UT-03-03 E.1: a session that was already ended cannot log out again', async () => {
    const repo = withSession(60_000);
    await new LogoutCommand('c0000000-0000-4000-8000-000000000001', repo).execute();
    const again = new LogoutCommand('c0000000-0000-4000-8000-000000000001', repo);
    expect(await again.execute()).toBe(false);
    expect(again.getErrorCode()).toBe('SESSION_EXPIRED');
  });

  it('UT-03-04 E.2: a server error gives an error message so the homeowner can retry', async () => {
    const repo = withSession(60_000);
    repo.failOn.add('invalidateSession');
    const command = new LogoutCommand('c0000000-0000-4000-8000-000000000001', repo);
    expect(await command.execute()).toBe(false);
    expect(command.getErrorCode()).toBe('SERVER_ERROR');
    expect(command.getErrorMessage()).toBe(MSG.logout.serverError);
    expect(repo.sessions[0].state).toBe('active');
  });
});

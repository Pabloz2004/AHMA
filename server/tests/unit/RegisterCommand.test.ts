import { describe, expect, it } from 'vitest';
import { RegisterCommand } from '../../src/applogic/RegisterCommand';
import { checkPasswordHash } from '../../src/applogic/passwordHasher';
import { MSG } from '../../src/config/rules';
import { FakeRepository } from '../helpers/fakeRepository';

const valid = {
  fullName: 'Jamie Tester',
  email: 'Jamie.Tester@Example.com',
  password: 'Correct-Horse-Battery-9',
  passwordConfirm: 'Correct-Horse-Battery-9',
  twoFactorEnabled: false,
  termsAccepted: true,
};

async function run(details: Record<string, unknown>, repo = new FakeRepository()) {
  const command = new RegisterCommand(details, repo);
  const ok = await command.execute();
  return { ok, command, repo };
}

describe('RegisterCommand (AHMA-01)', () => {
  it('UT-01-01 creates the account with a salted hash, a lower-case email and the two-factor choice', async () => {
    const { ok, repo } = await run({ ...valid, twoFactorEnabled: true });
    expect(ok).toBe(true);
    const saved = repo.homeowners[0];
    expect(saved.email).toBe('jamie.tester@example.com');
    expect(saved.fullName).toBe('Jamie Tester');
    expect(saved.twoFactorEnabled).toBe(true);
    expect(saved.passwordHash).not.toContain(valid.password);
    expect(saved.passwordHash.startsWith('scrypt$')).toBe(true);
    expect(await checkPasswordHash(valid.password, saved.passwordHash)).toBe(true);
  });

  it('UT-01-02 uses a new salt for every hash', async () => {
    const repo = new FakeRepository();
    await run(valid, repo);
    await run({ ...valid, email: 'other@example.com' }, repo);
    expect(repo.homeowners[0].passwordHash).not.toBe(repo.homeowners[1].passwordHash);
  });

  it('UT-01-03 rule a: the full name is 1 to 70 characters', async () => {
    expect((await run({ ...valid, fullName: '   ' })).command.getFieldErrors().fullName).toBe(MSG.register.fullNameInvalid);
    expect((await run({ ...valid, fullName: 'x'.repeat(71) })).ok).toBe(false);
    expect((await run({ ...valid, fullName: 'x'.repeat(70) })).ok).toBe(true);
    expect((await run({ ...valid, fullName: 'x' })).ok).toBe(true);
  });

  it('UT-01-04 rule b: the email has the standard format', async () => {
    for (const email of ['', 'name', 'name@', '@example.com', 'name@example', 'na me@example.com']) {
      const { ok, command } = await run({ ...valid, email });
      expect(ok).toBe(false);
      expect(command.getFieldErrors().email).toBe(MSG.register.emailInvalid);
    }
  });

  it('UT-01-05 rule c / E.1: an email that is already registered (any case) is refused', async () => {
    const repo = new FakeRepository();
    repo.addHomeowner({ email: 'jamie.tester@example.com', passwordHash: 'x' });
    const { ok, command } = await run(valid, repo);
    expect(ok).toBe(false);
    expect(command.getErrorCode()).toBe('EMAIL_TAKEN');
    expect(command.getErrorMessage()).toBe(MSG.register.emailTaken);
    expect(repo.homeowners).toHaveLength(1);
  });

  it('UT-01-06 rule d / E.2: the password is 12 to 64 characters', async () => {
    const short = await run({ ...valid, password: 'Short-pw-11', passwordConfirm: 'Short-pw-11' });
    expect(short.ok).toBe(false);
    expect(short.command.getErrorMessage()).toBe(MSG.register.passwordPolicy);
    const long = 'L'.repeat(65);
    expect((await run({ ...valid, password: long, passwordConfirm: long })).ok).toBe(false);
    const max = 'Q7#'.repeat(21) + 'z';
    expect((await run({ ...valid, password: max, passwordConfirm: max })).ok).toBe(true);
  });

  it('UT-01-07 rule d / E.2: a commonly used or known-compromised password is refused', async () => {
    const { ok, command } = await run({ ...valid, password: 'Password1234', passwordConfirm: 'Password1234' });
    expect(ok).toBe(false);
    expect(command.getFieldErrors().password).toBe(MSG.register.passwordCommon);
    expect((await run({ ...valid, password: 'qwertyuiop123', passwordConfirm: 'qwertyuiop123' })).ok).toBe(false);
  });

  it('UT-01-08 rule e: the password and the confirmation match', async () => {
    const { ok, command } = await run({ ...valid, passwordConfirm: 'Correct-Horse-Battery-8' });
    expect(ok).toBe(false);
    expect(command.getFieldErrors().passwordConfirm).toBe(MSG.register.passwordMismatch);
  });

  it('UT-01-09 rule f: the terms-of-use checkbox is selected', async () => {
    const { ok, command, repo } = await run({ ...valid, termsAccepted: false });
    expect(ok).toBe(false);
    expect(command.getFieldErrors().terms).toBe(MSG.register.termsRequired);
    expect(repo.homeowners).toHaveLength(0);
  });

  it('UT-01-10 reports every invalid field at once', async () => {
    const { command } = await run({});
    expect(Object.keys(command.getFieldErrors()).sort()).toEqual(['email', 'fullName', 'password', 'passwordConfirm', 'terms']);
    expect(command.getErrorMessage()).toBe(MSG.register.fixErrors);
  });

  it('UT-01-11 a database error creates no account and shows a server error', async () => {
    const repo = new FakeRepository();
    repo.failOn.add('saveHomeowner');
    const { ok, command } = await run(valid, repo);
    expect(ok).toBe(false);
    expect(command.getErrorCode()).toBe('SERVER_ERROR');
    expect(command.getErrorMessage()).toBe(MSG.app.serverError);
  });
});

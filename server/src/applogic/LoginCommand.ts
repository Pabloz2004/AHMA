// LoginCommand: AHMA-02 Log In. Counts failed attempts, locks the account, creates the session
// and keeps the sessionId.
import { config } from '../config/config';
import { MSG, RULES } from '../config/rules';
import type { RepositoryOperations } from '../datastore/repos-interface/RepositoryInterface';
import { authLog, maskEmail } from './authLog';
import { clock } from './clock';
import { Command, text } from './Command';
import { checkPasswordHash, getDummyHash } from './passwordHasher';
import { EMAIL_FORMAT } from './RegisterCommand';

const MINUTE = 60_000;

export class LoginCommand extends Command {
  private readonly email: string;
  private readonly password: string;
  private sessionId = '';

  constructor(email: unknown, password: unknown, repository: RepositoryOperations) {
    super(repository);
    this.email = text(email).toLowerCase();
    this.password = typeof password === 'string' ? password : '';
  }

  getSessionId(): string {
    return this.sessionId;
  }

  async execute(): Promise<boolean> {
    // Step 1 / E.1: both fields are filled and the email format is valid.
    const errors: Record<string, string> = {};
    if (this.email === '') errors.email = MSG.login.emailRequired;
    else if (!EMAIL_FORMAT.test(this.email) || this.email.length > RULES.email.max) errors.email = MSG.login.emailInvalid;
    if (this.password === '') errors.password = MSG.login.passwordRequired;
    if (Object.keys(errors).length > 0) {
      return this.fail('INVALID_INPUT', Object.values(errors)[0], errors);
    }

    const now = clock.now();
    const maxFailures = RULES.login.maxFailedAttempts;
    let createdSession = '';
    try {
      const passwordHash = await this.repository.getPasswordHash(this.email);
      if (passwordHash !== null) {
        // E.3: while the account is locked, every attempt is refused, even with the correct password.
        if (await this.repository.isAccountLocked(this.email, now)) {
          authLog.record('LOGIN_FAILURE', 'account locked', maskEmail(this.email));
          return this.fail('ACCOUNT_LOCKED', MSG.login.locked, {});
        }
        // When the lock has expired, the count starts again from 0.
        if ((await this.repository.getLockedUntil(this.email)) !== null) {
          await this.repository.resetFailedLogins(this.email);
        }
      }

      // Step 2: verify the password. An unknown email is checked against a dummy hash so it takes as long.
      const verified = await this.verifyPassword(this.password, passwordHash ?? (await getDummyHash()));
      if (!verified || passwordHash === null) {
        if (passwordHash !== null) {
          // E.2: add 1 to the failed-login count (never above 5). E.3: the fifth failure locks the account.
          const count = await this.repository.recordFailedLogin(this.email, maxFailures);
          if (count >= maxFailures) {
            await this.repository.lockAccount(this.email, new Date(now.getTime() + RULES.login.lockMinutes * MINUTE));
            authLog.record('LOCKOUT', `account locked for ${RULES.login.lockMinutes} minutes`, maskEmail(this.email));
            return this.fail('ACCOUNT_LOCKED', MSG.login.locked, {});
          }
        }
        authLog.record('LOGIN_FAILURE', 'invalid email or password', maskEmail(this.email));
        // One generic message that does not reveal whether the email or the password was wrong.
        return this.fail('INVALID_CREDENTIALS', MSG.login.invalidCredentials, {});
      }

      // Step 4: create the session ('active', expiresAt = createdAt + 15 minutes).
      const expiresAt = new Date(now.getTime() + config.sessionMinutes * MINUTE);
      createdSession = await this.repository.createSession(this.email, now, expiresAt);
      // Step 5: reset the failed-login count and record the login.
      await this.repository.resetFailedLogins(this.email);
      await this.repository.recordLogin(this.email, now);
      this.sessionId = createdSession;
      authLog.record('LOGIN_SUCCESS', 'session created', maskEmail(this.email));
      return true;
    } catch {
      // E.4: a server or database error. No session is left behind.
      if (createdSession) await this.repository.invalidateSession(createdSession).catch(() => undefined);
      this.sessionId = '';
      authLog.record('LOGIN_FAILURE', 'server error', maskEmail(this.email));
      return this.fail('SERVER_ERROR', MSG.login.serverError, {});
    }
  }

  private async verifyPassword(password: string, passwordHash: string): Promise<boolean> {
    try {
      return await checkPasswordHash(password, passwordHash);
    } catch {
      return false;
    }
  }
}

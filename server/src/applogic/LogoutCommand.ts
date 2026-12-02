// LogoutCommand: AHMA-03 Log Out. Checks that the session is active and ends it.
import { MSG } from '../config/rules';
import type { RepositoryOperations } from '../datastore/repos-interface/RepositoryInterface';
import { authLog } from './authLog';
import { clock } from './clock';
import { Command, text } from './Command';

export class LogoutCommand extends Command {
  private readonly sessionId: string;

  constructor(sessionId: unknown, repository: RepositoryOperations) {
    super(repository);
    this.sessionId = text(sessionId);
  }

  async execute(): Promise<boolean> {
    try {
      if (this.sessionId === '' || !(await this.repository.isSessionActive(this.sessionId, clock.now()))) {
        // E.1: the session has already expired (or was never valid). Make sure it is ended.
        if (this.sessionId !== '') await this.repository.invalidateSession(this.sessionId);
        authLog.record('LOGOUT', 'session already expired', 'session');
        return this.fail('SESSION_EXPIRED', MSG.login.sessionExpired, {});
      }
      await this.repository.invalidateSession(this.sessionId);
      authLog.record('LOGOUT', 'session ended', 'session');
      return true;
    } catch {
      // E.2: a server error. The homeowner can retry.
      authLog.record('LOGOUT', 'server error', 'session');
      return this.fail('SERVER_ERROR', MSG.logout.serverError, {});
    }
  }
}

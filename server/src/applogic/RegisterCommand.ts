// RegisterCommand: AHMA-01 Register Personal Account.
import { MSG, RULES } from '../config/rules';
import type { RepositoryOperations } from '../datastore/repos-interface/RepositoryInterface';
import type { RegistrationDetails } from '../types';
import { Command, checked, length, text } from './Command';
import { isCommonPassword } from './commonPasswords';
import { createPasswordHash } from './passwordHasher';

export const EMAIL_FORMAT = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*\.[A-Za-z]{2,}$/;

export class RegisterCommand extends Command {
  private readonly details: RegistrationDetails;

  constructor(details: RegistrationDetails, repository: RepositoryOperations) {
    super(repository);
    this.details = details ?? {};
  }

  async execute(): Promise<boolean> {
    if (!this.validate(this.details)) return false;
    const email = text(this.details.email).toLowerCase();
    try {
      // Rule c: the email address is not already registered (E.1).
      if (await this.repository.emailExists(email)) {
        return this.fail('EMAIL_TAKEN', MSG.register.emailTaken, { email: MSG.register.emailTaken });
      }
      const passwordHash = await this.hashPassword(this.details.password as string);
      await this.repository.saveHomeowner({
        fullName: text(this.details.fullName),
        email,
        passwordHash,
        twoFactorEnabled: checked(this.details.twoFactorEnabled),
      });
      return true;
    } catch (error) {
      // Two registrations of the same email at the same moment: the unique index refuses the second.
      if ((error as { code?: string }).code === '23505') {
        return this.fail('EMAIL_TAKEN', MSG.register.emailTaken, { email: MSG.register.emailTaken });
      }
      return this.fail('SERVER_ERROR', MSG.app.serverError, {});
    }
  }

  /** Rules a, b, d, e and f. Collects every field error so they can all be shown next to the fields. */
  private validate(details: RegistrationDetails): boolean {
    const errors: Record<string, string> = {};
    const fullName = text(details.fullName);
    if (length(fullName) < RULES.fullName.min || length(fullName) > RULES.fullName.max || fullName.includes('\u0000')) {
      errors.fullName = MSG.register.fullNameInvalid;
    }
    const email = text(details.email);
    if (email.length > RULES.email.max || !EMAIL_FORMAT.test(email)) {
      errors.email = MSG.register.emailInvalid;
    }
    const password = typeof details.password === 'string' ? details.password : '';
    if (length(password) < RULES.password.min || length(password) > RULES.password.max) {
      errors.password = MSG.register.passwordPolicy;
    } else if (isCommonPassword(password)) {
      errors.password = MSG.register.passwordCommon;
    }
    const confirmation = typeof details.passwordConfirm === 'string' ? details.passwordConfirm : '';
    if (confirmation !== password || confirmation === '') {
      errors.passwordConfirm = MSG.register.passwordMismatch;
    }
    if (!checked(details.termsAccepted)) {
      errors.terms = MSG.register.termsRequired;
    }
    const fields = Object.keys(errors);
    if (fields.length === 0) return true;
    // E.2: when only the password breaks the policy, explain the policy and ask for a new password.
    const onlyPassword = fields.every((f) => f === 'password' || f === 'passwordConfirm') && errors.password;
    this.fail('INVALID_INPUT', onlyPassword ? errors.password : MSG.register.fixErrors, errors);
    return false;
  }

  /** Stores the password only as a salted, slow hash (scrypt). */
  private async hashPassword(password: string): Promise<string> {
    return createPasswordHash(password);
  }
}

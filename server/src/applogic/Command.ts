// Command (abstract): the Command pattern. AppController (the invoker) creates one concrete command
// for each request and calls execute(). Every business rule of a use case is in its Command class.
import type { RepositoryOperations } from '../datastore/repos-interface/RepositoryInterface';
import type { ErrorCode } from './requestContext';

export abstract class Command {
  protected errorMessage = '';
  /** Supporting attributes: which kind of error happened and which fields were wrong. */
  protected errorCode: ErrorCode | null = null;
  protected fieldErrors: Record<string, string> = {};

  /** The link to RepositoryInterface: commands reach the data only through it. */
  protected readonly repository: RepositoryOperations;

  protected constructor(repository: RepositoryOperations) {
    this.repository = repository;
  }

  /** Runs the use case. Returns true on success, false with an error message otherwise. */
  abstract execute(): Promise<boolean>;

  getErrorMessage(): string {
    return this.errorMessage;
  }

  getErrorCode(): ErrorCode | null {
    return this.errorCode;
  }

  getFieldErrors(): Record<string, string> {
    return { ...this.fieldErrors };
  }

  /** Records an error and returns false, so that `return this.fail(...)` ends execute(). */
  protected fail(code: ErrorCode, message: string, fieldErrors: Record<string, string> = this.fieldErrors): false {
    this.errorCode = code;
    this.errorMessage = message;
    this.fieldErrors = fieldErrors;
    return false;
  }
}

/** Reads an optional text input: trimmed string, or '' when it is missing. Non-strings count as invalid. */
export function text(value: unknown): string {
  if (value === undefined || value === null) return '';
  if (typeof value === 'number') return String(value);
  return typeof value === 'string' ? value.trim() : '\u0000invalid';
}

/** Reads a checkbox value sent as JSON or form data. */
export function checked(value: unknown): boolean {
  return value === true || value === 'true' || value === 'on' || value === '1';
}

/** Length in characters (code points), so that emoji and accents count once. */
export function length(value: string): number {
  return [...value].length;
}

// Per-request storage for the results that AppController's getters return.
// AppController is one shared object (Singleton); AsyncLocalStorage gives every request its own
// result slot, so two homeowners using the app at the same time never read each other's results.
import { AsyncLocalStorage } from 'node:async_hooks';

export type ErrorCode =
  | 'INVALID_INPUT'
  | 'EMAIL_TAKEN'
  | 'INVALID_CREDENTIALS'
  | 'ACCOUNT_LOCKED'
  | 'SESSION_EXPIRED'
  | 'NOT_FOUND'
  | 'AI_UNAVAILABLE'
  | 'NO_DIAGNOSIS'
  | 'SERVER_ERROR';

export interface RequestResult {
  sessionId: string;
  probableCause: string;
  recommendedStep: string;
  safetyCritical: boolean;
  nextDueDate: string | null;
  createdId: string;
  errorMessage: string;
  errorCode: ErrorCode | null;
  fieldErrors: Record<string, string>;
}

export function emptyResult(): RequestResult {
  return {
    sessionId: '',
    probableCause: '',
    recommendedStep: '',
    safetyCritical: false,
    nextDueDate: null,
    createdId: '',
    errorMessage: '',
    errorCode: null,
    fieldErrors: {},
  };
}

const storage = new AsyncLocalStorage<RequestResult>();

/** Runs `work` with a fresh result slot (the API does this once for every request). */
export function runInRequestContext<T>(work: () => T): T {
  return storage.run(emptyResult(), work);
}

/** The result slot of the current request. Outside a request a throw-away slot is returned. */
export function currentResult(): RequestResult {
  return storage.getStore() ?? emptyResult();
}

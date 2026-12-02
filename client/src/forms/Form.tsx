// Form: the abstract superclass of the five forms of the Web-Client (Figure C.1).
// display() draws the form; showError(message) shows an error and keeps the homeowner on the
// same screen with the wrong fields highlighted. Forms hold no business rules: they call the
// thin client module (api/appController.ts), and the server validates every rule.
import { Component, createRef, type ReactNode } from 'react';
import { ServerUnreachableError } from '../api/http';
import type { RouterProps } from '../components/withRouter';

export interface FormState {
  error: string;
  fieldErrors: Record<string, string>;
  serverDown: boolean;
  busy: boolean;
}

export const initialFormState: FormState = { error: '', fieldErrors: {}, serverDown: false, busy: false };

export abstract class Form<P = object, S extends FormState = FormState> extends Component<P & RouterProps, S> {
  protected readonly formRef = createRef<HTMLDivElement>();
  private retryAction: (() => void) | null = null;

  /** Draws the current step of the form. */
  abstract display(): ReactNode;

  /** Shows an error message (and the fields to highlight); the homeowner stays on the same screen. */
  showError(message: string, fieldErrors: Record<string, string> = {}): void {
    this.setState({ error: message, fieldErrors, serverDown: false, busy: false } as Pick<S, keyof FormState>, () => {
      const root = this.formRef.current;
      const target = root?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? root?.querySelector<HTMLElement>('.alert-error');
      target?.focus();
    });
  }

  /**
   * Stores changed field values and clears the errors of those fields (or of `errorKeys`).
   * When no field error remains, the error banner is cleared too.
   */
  protected changeField(changes: Partial<S>, ...errorKeys: string[]): void {
    this.setState(changes as Pick<S, keyof S>);
    this.clearFieldErrors(...(errorKeys.length > 0 ? errorKeys : Object.keys(changes)));
  }

  protected clearFieldErrors(...fields: string[]): void {
    this.setState((previous) => {
      if (!fields.some((field) => field in previous.fieldErrors)) return null;
      const fieldErrors = { ...previous.fieldErrors };
      for (const field of fields) delete fieldErrors[field];
      const remaining = Object.values(fieldErrors).some(Boolean);
      return { fieldErrors, error: remaining ? previous.error : '' } as Pick<S, keyof FormState>;
    });
  }

  /** Clears the error state before a new attempt. */
  protected clearErrors(): void {
    this.setState({ error: '', fieldErrors: {}, serverDown: false } as Pick<S, keyof FormState>);
  }

  /** Runs a request; when the server cannot be reached, shows the notice with a Retry link. */
  protected async attempt(action: () => Promise<void>): Promise<void> {
    this.retryAction = () => void this.attempt(action);
    this.setState({ busy: true, error: '', fieldErrors: {}, serverDown: false } as Pick<S, keyof FormState>);
    try {
      await action();
    } catch (error) {
      if (error instanceof ServerUnreachableError) {
        this.setState({ serverDown: true } as Pick<S, keyof FormState>);
      } else {
        throw error;
      }
    } finally {
      this.setState({ busy: false } as Pick<S, keyof FormState>);
    }
  }

  protected retry = (): void => {
    this.retryAction?.();
  };

  render(): ReactNode {
    return (
      <div ref={this.formRef} className="form-root">
        {this.display()}
      </div>
    );
  }
}

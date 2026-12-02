// AuthForm: registration (AHMA-01), login (AHMA-02), the account menu and the logout
// confirmation (AHMA-03).
import type { FormEvent, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { appController } from '../api/appController';
import { CheckboxField, TextField } from '../components/Field';
import { Alert, ServerNotice } from '../components/Notice';
import { SessionContext, type SessionContextValue } from '../components/session';
import { withRouter } from '../components/withRouter';
import { MSG, RULES } from '../messages';
import { Form, initialFormState, type FormState } from './Form';

export type AuthMode = 'login' | 'register' | 'accountMenu' | 'logoutConfirm';

interface Props {
  mode: AuthMode;
}

interface State extends FormState {
  fullName: string;
  email: string;
  password: string;
  passwordConfirm: string;
  twoFactorEnabled: boolean;
  termsAccepted: boolean;
  confirmation: string;
}

export interface LoginNotice {
  notice?: string;
  kind?: 'success' | 'info' | 'warning';
}

const blank = {
  fullName: '',
  email: '',
  password: '',
  passwordConfirm: '',
  twoFactorEnabled: false,
  termsAccepted: false,
  confirmation: '',
};

export class AuthForm extends Form<Props, State> {
  static contextType = SessionContext;
  declare context: SessionContextValue;

  state: State = { ...initialFormState, ...blank };
  private inactivityTimer: number | undefined;

  componentDidMount(): void {
    if (this.props.mode === 'register') this.restartInactivityTimer();
  }

  componentDidUpdate(previous: Props): void {
    if (previous.mode !== this.props.mode) {
      this.setState({ ...initialFormState, ...blank });
      window.clearTimeout(this.inactivityTimer);
      if (this.props.mode === 'register') this.restartInactivityTimer();
    }
  }

  componentWillUnmount(): void {
    window.clearTimeout(this.inactivityTimer);
  }

  // ---------- Operations of the class diagram ----------

  /** AHMA-01: sends the registration details. */
  async submitRegistration(details: Record<string, unknown>): Promise<void> {
    await this.attempt(async () => {
      if (await appController.register(details)) {
        const confirmation = details.twoFactorEnabled ? `${MSG.register.success} ${MSG.register.twoFactorNotice}` : MSG.register.success;
        this.showConfirmation(confirmation);
        this.redirectToLogin({ notice: confirmation, kind: 'success' });
      } else {
        this.showError(appController.getErrorMessage(), appController.getFieldErrors());
      }
    });
  }

  /** AHMA-02: sends the email and password. */
  async submitLogin(email: string, password: string): Promise<void> {
    await this.attempt(async () => {
      if (await appController.login(email, password)) {
        this.setState({ password: '' });
        this.redirectToDashboard();
      } else {
        const fieldErrors = appController.getFieldErrors();
        this.setState({ password: '' });
        this.showError(appController.getErrorMessage(), fieldErrors);
      }
    });
  }

  /** AHMA-03: ends the session on the server, clears the browser data and shows Login. */
  async submitLogout(sessionId: string): Promise<void> {
    await this.attempt(async () => {
      const ok = await appController.logout(sessionId);
      if (ok) {
        this.clearSessionData();
        this.redirectToLogin({ notice: MSG.login.loggedOut, kind: 'info' });
      } else if (appController.getErrorCode() === 'SESSION_EXPIRED') {
        this.clearSessionData();
        this.redirectToLogin({ notice: MSG.login.sessionExpired, kind: 'warning' });
      } else {
        this.showError(appController.getErrorMessage() || MSG.logout.serverError);
      }
    });
  }

  showConfirmation(message: string): void {
    this.setState({ confirmation: message });
  }

  /** Removes everything the browser kept about the session (the cookie itself is HTTP-only and cleared by the server). */
  clearSessionData(): void {
    appController.clear();
    this.context?.setSession(null);
    try {
      window.sessionStorage.clear();
    } catch {
      // Storage can be unavailable (private mode); nothing to clear then.
    }
  }

  redirectToLogin(notice: LoginNotice = {}): void {
    this.props.navigate('/login', { replace: true, state: notice });
  }

  redirectToDashboard(): void {
    this.props.navigate('/dashboard', { replace: true });
  }

  // ---------- Registration form inactivity (30 minutes) ----------

  private restartInactivityTimer = (): void => {
    window.clearTimeout(this.inactivityTimer);
    this.inactivityTimer = window.setTimeout(() => {
      this.setState({ ...initialFormState, ...blank });
      this.redirectToLogin({ notice: MSG.register.expired, kind: 'info' });
    }, RULES.registrationFormTimeoutMinutes * 60_000);
  };

  private update = (changes: Partial<State>): void => {
    // The terms checkbox reports its error under the key 'terms'.
    const keys = Object.keys(changes).map((key) => (key === 'termsAccepted' ? 'terms' : key));
    this.changeField(changes, ...keys);
    if (this.props.mode === 'register') this.restartInactivityTimer();
  };

  // ---------- Display ----------

  display(): ReactNode {
    switch (this.props.mode) {
      case 'register':
        return this.displayRegistration();
      case 'accountMenu':
        return this.displayAccountMenu();
      case 'logoutConfirm':
        return this.displayLogoutConfirmation();
      default:
        return this.displayLogin();
    }
  }

  private displayLogin(): ReactNode {
    const { email, password, error, fieldErrors, serverDown, busy } = this.state;
    const notice = (this.props.location.state ?? {}) as LoginNotice;
    const onSubmit = (event: FormEvent) => {
      event.preventDefault();
      void this.submitLogin(email, password);
    };
    return (
      <section className="card card-narrow" aria-labelledby="login-title">
        <h1 id="login-title">{MSG.login.title}</h1>
        {notice.notice && !error && <Alert kind={notice.kind ?? 'info'}>{notice.notice}</Alert>}
        {serverDown && <ServerNotice onRetry={this.retry} />}
        {error && <Alert kind="error">{error}</Alert>}
        <form onSubmit={onSubmit} noValidate>
          <TextField id="email" label={MSG.login.email} type="email" autoComplete="email" value={email}
            error={fieldErrors.email} onChange={(e) => this.update({ email: e.target.value })} />
          <TextField id="password" label={MSG.login.password} type="password" autoComplete="current-password" value={password}
            error={fieldErrors.password} onChange={(e) => this.update({ password: e.target.value })} />
          <div className="actions">
            <button type="submit" className="btn btn-primary" disabled={busy}>{MSG.login.submit}</button>
          </div>
        </form>
        <p className="secondary-line">
          {MSG.login.noAccount}{' '}
          <Link to="/register" className="btn btn-secondary btn-inline">{MSG.login.createAccount}</Link>
        </p>
      </section>
    );
  }

  private displayRegistration(): ReactNode {
    const s = this.state;
    const fe = s.fieldErrors;
    const onSubmit = (event: FormEvent) => {
      event.preventDefault();
      void this.submitRegistration({
        fullName: s.fullName,
        email: s.email,
        password: s.password,
        passwordConfirm: s.passwordConfirm,
        twoFactorEnabled: s.twoFactorEnabled,
        termsAccepted: s.termsAccepted,
      });
    };
    const decline = () => {
      this.setState({ ...initialFormState, ...blank });
      this.redirectToLogin({ notice: MSG.register.declined, kind: 'info' });
    };
    const emailTaken = this.state.fieldErrors.email === MSG.register.emailTaken;
    return (
      <section className="card card-narrow" aria-labelledby="register-title">
        <h1 id="register-title">{MSG.register.title}</h1>
        <p className="lead">{MSG.register.intro}</p>
        {s.serverDown && <ServerNotice onRetry={this.retry} />}
        {s.error && (
          <Alert kind="error">
            {s.error}
            {emailTaken && (
              <>
                {' '}
                <Link to="/password-recovery">{MSG.register.passwordRecoveryLink}</Link>
              </>
            )}
          </Alert>
        )}
        <form onSubmit={onSubmit} noValidate>
          <TextField id="fullName" label={MSG.register.fullName} autoComplete="name" value={s.fullName} error={fe.fullName}
            onChange={(e) => this.update({ fullName: e.target.value })} />
          <TextField id="email" label={MSG.register.email} type="email" autoComplete="email" value={s.email} error={fe.email}
            onChange={(e) => this.update({ email: e.target.value })} />
          <TextField id="password" label={MSG.register.password} type="password" autoComplete="new-password" value={s.password}
            error={fe.password} hint={MSG.register.passwordHint} onChange={(e) => this.update({ password: e.target.value })} />
          <TextField id="passwordConfirm" label={MSG.register.passwordConfirm} type="password" autoComplete="new-password"
            value={s.passwordConfirm} error={fe.passwordConfirm} onChange={(e) => this.update({ passwordConfirm: e.target.value })} />
          <CheckboxField id="twoFactorEnabled" label={MSG.register.twoFactor} checked={s.twoFactorEnabled}
            onChange={(checked) => this.update({ twoFactorEnabled: checked })} />
          <CheckboxField id="termsAccepted" label={MSG.register.terms} checked={s.termsAccepted} error={fe.terms}
            onChange={(checked) => this.update({ termsAccepted: checked })} />
          <div className="actions">
            <button type="submit" className="btn btn-primary" disabled={s.busy}>{MSG.register.submit}</button>
            <button type="button" className="btn btn-secondary" onClick={decline}>{MSG.register.decline}</button>
          </div>
        </form>
      </section>
    );
  }

  private displayAccountMenu(): ReactNode {
    const homeowner = this.context?.session?.homeowner;
    const from = (this.props.location.state as { from?: string } | null)?.from ?? '/dashboard';
    return (
      <section className="card card-narrow" aria-labelledby="account-title">
        <h1 id="account-title">{MSG.logout.accountOptions}</h1>
        {homeowner && (
          <p className="lead">
            {MSG.logout.signedInAs} <strong>{homeowner.fullName}</strong> ({homeowner.email})
          </p>
        )}
        <div className="actions">
          <button type="button" className="btn btn-primary" onClick={() => this.props.navigate('/logout', { state: { from } })}>
            {MSG.logout.logOut}
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => this.props.navigate(from)}>
            {MSG.logout.cancel}
          </button>
        </div>
      </section>
    );
  }

  private displayLogoutConfirmation(): ReactNode {
    const { error, serverDown, busy } = this.state;
    const from = (this.props.location.state as { from?: string } | null)?.from ?? '/dashboard';
    return (
      <section className="card card-narrow" aria-labelledby="logout-title" role="dialog" aria-modal="false">
        <h1 id="logout-title">{MSG.logout.confirmTitle}</h1>
        <p className="lead">{MSG.logout.confirmBody}</p>
        {serverDown && <ServerNotice onRetry={this.retry} />}
        {error && <Alert kind="error">{error}</Alert>}
        <div className="actions">
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void this.submitLogout(appController.getSessionId())}>
            {MSG.logout.confirm}
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => this.props.navigate(from, { replace: true })}>
            {MSG.logout.cancel}
          </button>
        </div>
      </section>
    );
  }
}

/** The form with the router props it needs (used by the routes in App.tsx). */
export const RoutedAuthForm = withRouter<Props>(AuthForm);

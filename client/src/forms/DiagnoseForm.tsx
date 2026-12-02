// DiagnoseForm (AHMA-05): the diagnosis form with the homeowner's appliances, then the result
// with the safety disclaimer.
import type { FormEvent, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { appController, type ApplianceSummary } from '../api/appController';
import { ServerUnreachableError } from '../api/http';
import { SelectField, TextArea } from '../components/Field';
import { Alert, ServerNotice } from '../components/Notice';
import { withRouter } from '../components/withRouter';
import { MSG } from '../messages';
import { Form, initialFormState, type FormState } from './Form';

interface State extends FormState {
  appliances: ApplianceSummary[] | null;
  applianceId: string;
  symptom: string;
  result: { probableCause: string; recommendedStep: string; safetyCritical: boolean; demo: boolean; applianceName: string } | null;
}

export function applianceLabel(a: ApplianceSummary): string {
  const identification = [a.brand, a.model].filter(Boolean).join(' ');
  return identification ? `${a.name} (${identification})` : a.name;
}

export class DiagnoseForm extends Form<object, State> {
  state: State = { ...initialFormState, appliances: null, applianceId: '', symptom: '', result: null };

  componentDidMount(): void {
    void this.loadAppliances();
  }

  private loadAppliances = async (): Promise<void> => {
    try {
      const appliances = await appController.getAppliances();
      if (appliances) this.showAppliances(appliances);
    } catch (error) {
      if (error instanceof ServerUnreachableError) this.setState({ serverDown: true });
    }
  };

  // ---------- Operations of the class diagram ----------

  showAppliances(applianceNames: ApplianceSummary[]): void {
    const wanted = this.props.searchParams.get('applianceId') ?? '';
    const preselected = applianceNames.some((a) => a.applianceId === wanted) ? wanted : '';
    this.setState({ appliances: applianceNames, applianceId: preselected || (applianceNames.length === 1 ? applianceNames[0].applianceId : ''), serverDown: false });
  }

  async submit(userId: string, details: { applianceId: string; symptom: string }): Promise<void> {
    await this.attempt(async () => {
      if (await appController.diagnose(userId, details)) {
        this.showDiagnosis(appController.getProbableCause(), appController.getRecommendedStep());
      } else {
        this.showError(appController.getErrorMessage(), appController.getFieldErrors());
      }
    });
  }

  /** A.1: discards the entries and returns to the Dashboard. */
  cancel(): void {
    this.setState({ symptom: '', applianceId: '', result: null });
    this.props.navigate('/dashboard');
  }

  showDiagnosis(probableCause: string, recommendedStep: string): void {
    const appliance = this.state.appliances?.find((a) => a.applianceId === this.state.applianceId);
    this.setState({
      result: {
        probableCause,
        recommendedStep,
        safetyCritical: appController.getSafetyCritical(),
        demo: appController.isDemoAnswer(),
        applianceName: appliance ? applianceLabel(appliance) : '',
      },
    });
  }

  // ---------- Display ----------

  display(): ReactNode {
    const { appliances, result, serverDown } = this.state;
    return (
      <section className="card" aria-labelledby="diagnose-title">
        <h1 id="diagnose-title">{result ? MSG.diagnose.resultTitle : MSG.diagnose.title}</h1>
        {serverDown && <ServerNotice onRetry={appliances === null ? () => void this.loadAppliances() : this.retry} />}
        {result ? this.displayResult() : appliances === null ? null : appliances.length === 0 ? this.displayNoAppliances() : this.displayForm()}
      </section>
    );
  }

  private displayNoAppliances(): ReactNode {
    return (
      <>
        <Alert kind="info">{MSG.diagnose.noAppliances}</Alert>
        <div className="actions">
          <Link to="/appliances/new" className="btn btn-primary">{MSG.dashboard.addAppliance}</Link>
          <Link to="/dashboard" className="btn btn-secondary">{MSG.diagnose.backToDashboard}</Link>
        </div>
      </>
    );
  }

  private displayForm(): ReactNode {
    const s = this.state;
    const onSubmit = (event: FormEvent) => {
      event.preventDefault();
      void this.submit('', { applianceId: s.applianceId, symptom: s.symptom });
    };
    return (
      <form onSubmit={onSubmit} noValidate>
        {s.error && <Alert kind="error">{s.error}</Alert>}
        <SelectField id="applianceId" label={MSG.diagnose.appliance} value={s.applianceId} error={s.fieldErrors.applianceId}
          onChange={(e) => this.changeField({ applianceId: e.target.value })}>
          <option value="">{MSG.diagnose.chooseAppliance}</option>
          {s.appliances!.map((a) => (
            <option key={a.applianceId} value={a.applianceId}>{applianceLabel(a)}</option>
          ))}
        </SelectField>
        <TextArea id="symptom" label={MSG.diagnose.symptom} hint={MSG.diagnose.symptomHint} rows={5} value={s.symptom}
          error={s.fieldErrors.symptom} onChange={(e) => this.changeField({ symptom: e.target.value })} />
        <div className="actions">
          <button type="submit" className="btn btn-primary" disabled={s.busy}>{s.busy ? MSG.diagnose.working : MSG.diagnose.submit}</button>
          <button type="button" className="btn btn-secondary" onClick={() => this.cancel()}>{MSG.diagnose.cancel}</button>
        </div>
      </form>
    );
  }

  private displayResult(): ReactNode {
    const r = this.state.result!;
    return (
      <div className="diagnosis" aria-live="polite">
        {r.demo && <p className="demo-label">{MSG.diagnose.demoLabel}</p>}
        {r.applianceName && <p className="lead">{r.applianceName}</p>}
        {r.safetyCritical && (
          <Alert kind="warning">
            <strong>{MSG.diagnose.safetyCritical}:</strong> {MSG.diagnose.safetyBox}
          </Alert>
        )}
        <h2>{MSG.diagnose.probableCause}</h2>
        <p data-testid="probable-cause">{r.probableCause}</p>
        <h2>{MSG.diagnose.recommendedStep}</h2>
        <p data-testid="recommended-step">{r.recommendedStep}</p>
        <p className="disclaimer">{MSG.diagnose.disclaimer}</p>
        <div className="actions">
          <button type="button" className="btn btn-primary" onClick={() => this.setState({ result: null, symptom: '' })}>
            {MSG.diagnose.another}
          </button>
          <Link to="/dashboard" className="btn btn-secondary">{MSG.diagnose.backToDashboard}</Link>
        </div>
      </div>
    );
  }
}

/** The form with the router props it needs (used by the routes in App.tsx). */
export const RoutedDiagnoseForm = withRouter<object>(DiagnoseForm);

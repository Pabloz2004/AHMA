// ScheduleForm (AHMA-06): select one of the homeowner's appliances, then enter the task.
import type { FormEvent, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { appController, type ApplianceSummary } from '../api/appController';
import { ServerUnreachableError } from '../api/http';
import { SelectField, TextField } from '../components/Field';
import { Alert, ServerNotice } from '../components/Notice';
import { withRouter } from '../components/withRouter';
import { MSG } from '../messages';
import { todayIso } from '../util/dates';
import { applianceLabel } from './DiagnoseForm';
import { Form, initialFormState, type FormState } from './Form';

interface State extends FormState {
  appliances: ApplianceSummary[] | null;
  step: 'appliance' | 'task';
  applianceId: string;
  description: string;
  frequencyDays: string;
  firstDueDate: string;
  priority: string;
}

export class ScheduleForm extends Form<object, State> {
  state: State = {
    ...initialFormState,
    appliances: null,
    step: 'appliance',
    applianceId: '',
    description: '',
    frequencyDays: '',
    firstDueDate: '',
    priority: '',
  };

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
    const preselected = applianceNames.some((a) => a.applianceId === wanted);
    this.setState({
      appliances: applianceNames,
      applianceId: preselected ? wanted : '',
      step: preselected ? 'task' : 'appliance',
      serverDown: false,
    });
  }

  /** Sends the new task. */
  async submit(userId: string, details: Record<string, string>): Promise<void> {
    await this.attempt(async () => {
      if (await appController.createSchedule(userId, details)) {
        this.showConfirmation(MSG.schedule.saved);
      } else {
        const fieldErrors = appController.getFieldErrors();
        // A missing or foreign appliance is chosen on the first step.
        if (fieldErrors.applianceId) this.setState({ step: 'appliance' });
        this.showError(appController.getErrorMessage(), fieldErrors);
      }
    });
  }

  /** A.1: discards the values and returns to the Maintenance Schedule screen. */
  cancel(): void {
    this.setState({ description: '', frequencyDays: '', firstDueDate: '', priority: '' });
    this.props.navigate('/schedule');
  }

  /** Shows the confirmation on the Maintenance Schedule screen, with the new task in the list. */
  showConfirmation(message: string): void {
    this.props.navigate('/schedule', { state: { notice: message, highlight: appController.getCreatedId() } });
  }

  // ---------- Display ----------

  display(): ReactNode {
    const { appliances, serverDown, error } = this.state;
    return (
      <section className="card" aria-labelledby="schedule-form-title">
        <h1 id="schedule-form-title">{MSG.schedule.createTitle}</h1>
        {serverDown && <ServerNotice onRetry={appliances === null ? () => void this.loadAppliances() : this.retry} />}
        {error && <Alert kind="error">{error}</Alert>}
        {appliances === null
          ? null
          : appliances.length === 0
            ? this.displayNoAppliances()
            : this.state.step === 'appliance'
              ? this.displayApplianceStep()
              : this.displayTaskStep()}
      </section>
    );
  }

  private displayNoAppliances(): ReactNode {
    return (
      <>
        <Alert kind="info">{MSG.schedule.noAppliances}</Alert>
        <div className="actions">
          <Link to="/appliances/new" className="btn btn-primary">{MSG.dashboard.addAppliance}</Link>
          <Link to="/schedule" className="btn btn-secondary">{MSG.schedule.cancel}</Link>
        </div>
      </>
    );
  }

  private displayApplianceStep(): ReactNode {
    const s = this.state;
    const onNext = (event: FormEvent) => {
      event.preventDefault();
      if (s.applianceId) this.setState({ step: 'task', error: '', fieldErrors: {} });
      else this.showError(MSG.schedule.applianceRequired, { applianceId: MSG.schedule.applianceRequired });
    };
    return (
      <form onSubmit={onNext} noValidate aria-labelledby="choose-appliance-title">
        <h2 id="choose-appliance-title">{MSG.schedule.chooseApplianceTitle}</h2>
        <SelectField id="applianceId" label={MSG.schedule.appliance} value={s.applianceId} error={s.fieldErrors.applianceId}
          onChange={(e) => this.changeField({ applianceId: e.target.value })}>
          <option value="">{MSG.schedule.chooseAppliance}</option>
          {s.appliances!.map((a) => (
            <option key={a.applianceId} value={a.applianceId}>{applianceLabel(a)}</option>
          ))}
        </SelectField>
        <div className="actions">
          <button type="submit" className="btn btn-primary">{MSG.schedule.next}</button>
          <button type="button" className="btn btn-secondary" onClick={() => this.cancel()}>{MSG.schedule.cancel}</button>
        </div>
      </form>
    );
  }

  private displayTaskStep(): ReactNode {
    const s = this.state;
    const fe = s.fieldErrors;
    const appliance = s.appliances!.find((a) => a.applianceId === s.applianceId);
    const onSubmit = (event: FormEvent) => {
      event.preventDefault();
      void this.submit('', {
        applianceId: s.applianceId,
        description: s.description,
        frequencyDays: s.frequencyDays,
        firstDueDate: s.firstDueDate,
        priority: s.priority,
      });
    };
    return (
      <form onSubmit={onSubmit} noValidate>
        <p className="lead">
          {MSG.schedule.appliance}: <strong>{appliance ? applianceLabel(appliance) : ''}</strong>{' '}
          <button type="button" className="btn btn-link" onClick={() => this.setState({ step: 'appliance' })}>
            {MSG.schedule.chooseApplianceTitle}
          </button>
        </p>
        <TextField id="description" label={MSG.schedule.description} value={s.description} error={fe.description}
          onChange={(e) => this.changeField({ description: e.target.value })} />
        <div className="grid-2">
          <TextField id="frequencyDays" label={MSG.schedule.frequencyDays} inputMode="numeric" value={s.frequencyDays}
            error={fe.frequencyDays} onChange={(e) => this.changeField({ frequencyDays: e.target.value })} />
          <TextField id="firstDueDate" label={MSG.schedule.firstDueDate} type="date" min={todayIso()} value={s.firstDueDate}
            error={fe.firstDueDate} onChange={(e) => this.changeField({ firstDueDate: e.target.value })} />
        </div>
        <SelectField id="priority" label={MSG.schedule.priority} value={s.priority} error={fe.priority}
          onChange={(e) => this.changeField({ priority: e.target.value })}>
          <option value="">{MSG.schedule.choosePriority}</option>
          <option value="High">High</option>
          <option value="Medium">Medium</option>
          <option value="Low">Low</option>
        </SelectField>
        <div className="actions">
          <button type="submit" className="btn btn-primary" disabled={s.busy}>{MSG.schedule.save}</button>
          <button type="button" className="btn btn-secondary" onClick={() => this.cancel()}>{MSG.schedule.cancel}</button>
        </div>
      </form>
    );
  }
}

/** The form with the router props it needs (used by the routes in App.tsx). */
export const RoutedScheduleForm = withRouter<object>(ScheduleForm);

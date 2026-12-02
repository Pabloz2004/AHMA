// RecordServiceForm (AHMA-07): select the completed task (or Record Repair and the appliance),
// then the service form. Notes are plain text: React encodes them and they are never rendered as HTML.
import type { FormEvent, ReactNode } from 'react';
import { appController, type ApplianceSummary, type TaskSummary } from '../api/appController';
import { ServerUnreachableError } from '../api/http';
import { SelectField, TextArea, TextField } from '../components/Field';
import { Alert, ServerNotice } from '../components/Notice';
import { withRouter } from '../components/withRouter';
import { MSG, RULES } from '../messages';
import { toDisplayDate, todayIso } from '../util/dates';
import { downscaleImageFile } from '../util/image';
import { applianceLabel } from './DiagnoseForm';
import { Form, initialFormState, type FormState } from './Form';

type Step = 'task' | 'repairAppliance' | 'service';

interface State extends FormState {
  tasks: TaskSummary[] | null;
  appliances: ApplianceSummary[] | null;
  step: Step;
  taskId: string;
  applianceId: string;
  completionDate: string;
  performedBy: string;
  providerName: string;
  cost: string;
  notes: string;
  attachment: File | null;
}

const emptyService = { completionDate: '', performedBy: 'Self', providerName: '', cost: '', notes: '', attachment: null };

export class RecordServiceForm extends Form<object, State> {
  state: State = {
    ...initialFormState,
    ...emptyService,
    tasks: null,
    appliances: null,
    step: 'task',
    taskId: '',
    applianceId: '',
  };

  componentDidMount(): void {
    void this.loadTasks();
  }

  private loadTasks = async (): Promise<void> => {
    try {
      const tasks = await appController.getTasks();
      if (tasks) this.showTasks(tasks);
    } catch (error) {
      if (error instanceof ServerUnreachableError) this.setState({ serverDown: true });
    }
  };

  private loadAppliances = async (): Promise<void> => {
    try {
      const appliances = await appController.getAppliances();
      if (appliances) this.setState({ appliances, serverDown: false });
    } catch (error) {
      if (error instanceof ServerUnreachableError) this.setState({ serverDown: true });
    }
  };

  // ---------- Operations of the class diagram ----------

  showTasks(taskSummaries: TaskSummary[]): void {
    this.setState({ tasks: taskSummaries, serverDown: false });
  }

  async submit(userId: string, details: FormData): Promise<void> {
    await this.attempt(async () => {
      if (await appController.recordService(userId, details)) {
        this.showConfirmation(appController.getNextDueDate());
      } else {
        this.showError(appController.getErrorMessage(), appController.getFieldErrors());
      }
    });
  }

  /** A.3: discards the entries and returns to the Maintenance Schedule screen. */
  cancel(): void {
    this.setState({ ...emptyService });
    this.props.navigate('/schedule');
  }

  /** Shows the confirmation with the task's next due date (none for a repair), then the Maintenance Schedule. */
  showConfirmation(nextDueDate: string | null): void {
    const notice = nextDueDate ? `${MSG.service.saved} ${MSG.service.nextDue} ${toDisplayDate(nextDueDate)}.` : MSG.service.repairSaved;
    this.props.navigate('/schedule', { state: { notice } });
  }

  // ---------- Steps ----------

  private selectTask(taskId: string): void {
    this.setState({ ...emptyService, step: 'service', taskId, applianceId: '', completionDate: todayIso(), error: '', fieldErrors: {} });
  }

  private startRepair = (): void => {
    this.setState({ step: 'repairAppliance', taskId: '', error: '', fieldErrors: {} });
    if (this.state.appliances === null) void this.loadAppliances();
  };

  private chooseAttachment = async (file: File | undefined): Promise<void> => {
    this.changeField({ attachment: file ? await downscaleImageFile(file) : null }, 'attachment');
  };

  private onSubmit = (event: FormEvent): void => {
    event.preventDefault();
    const s = this.state;
    const details = new FormData();
    if (s.taskId) details.append('taskId', s.taskId);
    else details.append('applianceId', s.applianceId);
    details.append('completionDate', s.completionDate);
    details.append('performedBy', s.performedBy);
    if (s.performedBy === 'Service Provider') details.append('providerName', s.providerName);
    details.append('cost', s.cost);
    details.append('notes', s.notes);
    if (s.attachment) details.append('attachment', s.attachment, s.attachment.name);
    void this.submit('', details);
  };

  // ---------- Display ----------

  display(): ReactNode {
    const s = this.state;
    const title = s.step === 'task' ? MSG.service.title : s.taskId ? MSG.service.title : MSG.service.repairTitle;
    const retry = s.tasks === null ? () => void this.loadTasks() : s.step === 'repairAppliance' && s.appliances === null ? () => void this.loadAppliances() : this.retry;
    return (
      <section className="card" aria-labelledby="service-title">
        <h1 id="service-title">{title}</h1>
        {s.serverDown && <ServerNotice onRetry={retry} />}
        {s.error && <Alert kind="error">{s.error}</Alert>}
        {s.step === 'task' && this.displayTaskStep()}
        {s.step === 'repairAppliance' && this.displayApplianceStep()}
        {s.step === 'service' && this.displayServiceForm()}
      </section>
    );
  }

  private displayTaskStep(): ReactNode {
    const { tasks } = this.state;
    if (tasks === null) return null;
    return (
      <>
        <h2>{MSG.service.chooseTaskTitle}</h2>
        {tasks.length === 0 ? (
          <p className="lead">{MSG.service.noTasks}</p>
        ) : (
          <ul className="choice-list">
            {tasks.map((task) => (
              <li key={task.taskId}>
                <div>
                  <strong>{task.description}</strong>
                  <span className="choice-meta">
                    {task.applianceName} · {MSG.schedule.colNextDue}: {toDisplayDate(task.nextDueDate)}
                  </span>
                </div>
                <button type="button" className="btn btn-secondary" onClick={() => this.selectTask(task.taskId)}
                  aria-label={`${MSG.service.select}: ${task.description}, ${task.applianceName}`}>
                  {MSG.service.select}
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="actions">
          <button type="button" className="btn btn-secondary" onClick={this.startRepair}>{MSG.service.recordRepair}</button>
          <button type="button" className="btn btn-link" onClick={() => this.cancel()}>{MSG.service.cancel}</button>
        </div>
      </>
    );
  }

  private displayApplianceStep(): ReactNode {
    const s = this.state;
    if (s.appliances === null) return null;
    const onNext = (event: FormEvent) => {
      event.preventDefault();
      if (s.applianceId) this.setState({ ...emptyService, step: 'service', completionDate: todayIso(), error: '', fieldErrors: {} });
      else this.showError(MSG.service.applianceRequired, { applianceId: MSG.service.applianceRequired });
    };
    return (
      <form onSubmit={onNext} noValidate>
        <h2>{MSG.service.chooseApplianceTitle}</h2>
        <SelectField id="applianceId" label={MSG.service.appliance} value={s.applianceId} error={s.fieldErrors.applianceId}
          onChange={(e) => this.changeField({ applianceId: e.target.value })}>
          <option value="">{MSG.service.chooseAppliance}</option>
          {s.appliances.map((a) => (
            <option key={a.applianceId} value={a.applianceId}>{applianceLabel(a)}</option>
          ))}
        </SelectField>
        <div className="actions">
          <button type="submit" className="btn btn-primary">{MSG.schedule.next}</button>
          <button type="button" className="btn btn-secondary" onClick={() => this.cancel()}>{MSG.service.cancel}</button>
        </div>
      </form>
    );
  }

  private displayServiceForm(): ReactNode {
    const s = this.state;
    const fe = s.fieldErrors;
    const task = s.tasks?.find((t) => t.taskId === s.taskId);
    const appliance = s.appliances?.find((a) => a.applianceId === s.applianceId);
    return (
      <form onSubmit={this.onSubmit} noValidate aria-labelledby="service-form-title">
        <h2 id="service-form-title">{MSG.service.formTitle}</h2>
        <p className="lead">
          {task ? (
            <>
              {MSG.service.task}: <strong>{task.description}</strong> · {task.applianceName}
            </>
          ) : (
            <>
              {MSG.service.appliance}: <strong>{appliance ? applianceLabel(appliance) : ''}</strong>
            </>
          )}
        </p>
        <TextField id="completionDate" label={MSG.service.completionDate} type="date" max={todayIso()} value={s.completionDate}
          error={fe.completionDate} onChange={(e) => this.changeField({ completionDate: e.target.value })} />
        <fieldset className={`field radio-group${fe.performedBy ? ' field-invalid' : ''}`}>
          <legend>{MSG.service.performedBy}</legend>
          <div className="radio-options">
          {(['Self', 'Service Provider'] as const).map((value) => (
            <label key={value} className="radio">
              <input type="radio" name="performedBy" value={value} checked={s.performedBy === value}
                onChange={() => this.changeField({ performedBy: value }, 'performedBy', 'providerName')} />
              {value === 'Self' ? MSG.service.self : MSG.service.provider}
            </label>
          ))}
          </div>
          {fe.performedBy && <p className="field-error">{fe.performedBy}</p>}
        </fieldset>
        {s.performedBy === 'Service Provider' && (
          <TextField id="providerName" label={MSG.service.providerName} value={s.providerName} error={fe.providerName}
            onChange={(e) => this.changeField({ providerName: e.target.value })} />
        )}
        <TextField id="cost" label={MSG.service.cost} optional inputMode="decimal" placeholder="0.00" value={s.cost} error={fe.cost}
          onChange={(e) => this.changeField({ cost: e.target.value })} />
        <TextArea id="notes" label={MSG.service.notes} optional rows={4} value={s.notes} error={fe.notes}
          onChange={(e) => this.changeField({ notes: e.target.value })} />
        <div className={`field${fe.attachment ? ' field-invalid' : ''}`}>
          <label htmlFor="attachment">
            {MSG.service.attachment}
            <span className="optional"> ({MSG.service.optional})</span>
          </label>
          <input id="attachment" name="attachment" type="file" accept={RULES.attachment.types.join(',')}
            aria-invalid={fe.attachment ? true : undefined} aria-describedby={fe.attachment ? 'attachment-error' : undefined}
            onChange={(e) => void this.chooseAttachment(e.target.files?.[0])} />
          <label htmlFor="attachmentCamera" className="camera-capture">
            {MSG.appliance.takePicture}
            <input id="attachmentCamera" type="file" accept="image/*" capture="environment" className="visually-hidden"
              onChange={(e) => void this.chooseAttachment(e.target.files?.[0])} />
          </label>
          {fe.attachment && <p className="field-error" id="attachment-error">{fe.attachment}</p>}
        </div>
        <div className="actions">
          <button type="submit" className="btn btn-primary" disabled={s.busy}>{MSG.service.save}</button>
          <button type="button" className="btn btn-secondary" onClick={() => this.cancel()}>{MSG.service.cancel}</button>
        </div>
      </form>
    );
  }
}

/** The form with the router props it needs (used by the routes in App.tsx). */
export const RoutedRecordServiceForm = withRouter<object>(RecordServiceForm);

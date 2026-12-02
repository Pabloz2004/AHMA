// AddApplianceForm (AHMA-04): instructions and camera consent, the camera (or a file upload),
// the appliance details, and the confirmation.
import { createRef, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { appController } from '../api/appController';
import { TextField } from '../components/Field';
import { Alert, ServerNotice } from '../components/Notice';
import { withRouter } from '../components/withRouter';
import { MSG, RULES } from '../messages';
import { todayIso } from '../util/dates';
import { captureFrame, downscaleImageFile } from '../util/image';
import { Form, initialFormState, type FormState } from './Form';

type Step = 'start' | 'camera' | 'details' | 'done';

interface State extends FormState {
  step: Step;
  cameraMessage: string;
  captured: File | null;
  photo: File | null;
  photoPreview: string;
  name: string;
  type: string;
  brand: string;
  model: string;
  dateAcquired: string;
  warrantyMonths: string;
  savedName: string;
  savedId: string;
  confirmation: string;
}

const emptyDetails = { name: '', type: '', brand: '', model: '', dateAcquired: '', warrantyMonths: '0' };

export class AddApplianceForm extends Form<object, State> {
  state: State = {
    ...initialFormState,
    ...emptyDetails,
    step: 'start',
    cameraMessage: '',
    captured: null,
    photo: null,
    photoPreview: '',
    savedName: '',
    savedId: '',
    confirmation: '',
  };

  private readonly videoRef = createRef<HTMLVideoElement>();
  private stream: MediaStream | null = null;

  componentWillUnmount(): void {
    this.stopCamera();
    if (this.state.photoPreview) URL.revokeObjectURL(this.state.photoPreview);
  }

  // ---------- Operations of the class diagram ----------

  /** Opens the camera after the homeowner's consent (A.1). Without a camera, offers a file upload. */
  async requestCameraAccess(): Promise<void> {
    this.clearErrors();
    if (!navigator.mediaDevices?.getUserMedia) {
      this.setState({ step: 'details', cameraMessage: MSG.appliance.cameraUnavailable });
      return;
    }
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      });
      this.setState({ step: 'camera', captured: null, cameraMessage: '' }, () => {
        const video = this.videoRef.current;
        if (video && this.stream) {
          video.srcObject = this.stream;
          void video.play().catch(() => undefined);
        }
      });
    } catch {
      this.stopCamera();
      this.setState({ step: 'details', cameraMessage: MSG.appliance.cameraUnavailable });
    }
  }

  /** Sends the appliance (and the photo, if any) for this homeowner. */
  async submit(userId: string, details: FormData): Promise<void> {
    await this.attempt(async () => {
      if (await appController.addAppliance(userId, details)) {
        this.showConfirmation(MSG.appliance.saved);
      } else {
        this.showError(appController.getErrorMessage(), appController.getFieldErrors());
      }
    });
  }

  showConfirmation(message: string): void {
    this.setState({ step: 'done', savedName: this.state.name.trim(), savedId: appController.getCreatedId(), error: '', confirmation: message });
  }

  // ---------- Camera and photo ----------

  private stopCamera(): void {
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
  }

  private takePicture = async (): Promise<void> => {
    const video = this.videoRef.current;
    const file = video ? await captureFrame(video) : null;
    if (!file) {
      this.showError(MSG.appliance.imageInvalid, { image: MSG.appliance.imageInvalid });
      return;
    }
    this.setPhoto(file);
    this.setState({ captured: file });
    video?.pause();
  };

  private retake = (): void => {
    this.setState({ captured: null });
    void this.videoRef.current?.play().catch(() => undefined);
  };

  private usePhoto = (): void => {
    this.stopCamera();
    this.setState({ step: 'details' });
  };

  private setPhoto(file: File | null): void {
    if (this.state.photoPreview) URL.revokeObjectURL(this.state.photoPreview);
    this.setState({ photo: file, photoPreview: file ? URL.createObjectURL(file) : '' });
  }

  private chooseFile = async (file: File | undefined): Promise<void> => {
    if (!file) return;
    this.setPhoto(await downscaleImageFile(file));
    this.setState({ step: 'details', fieldErrors: { ...this.state.fieldErrors, image: '' } });
  };

  private skipPhoto = (): void => {
    this.stopCamera();
    this.setPhoto(null);
    this.setState({ step: 'details', cameraMessage: '' });
  };

  private cancel = (): void => {
    this.stopCamera();
    this.props.navigate('/dashboard');
  };

  private onSubmit = (event: FormEvent): void => {
    event.preventDefault();
    const s = this.state;
    const details = new FormData();
    details.append('name', s.name);
    details.append('type', s.type);
    details.append('brand', s.brand);
    details.append('model', s.model);
    details.append('dateAcquired', s.dateAcquired);
    details.append('warrantyMonths', s.warrantyMonths);
    if (s.photo) details.append('photo', s.photo, s.photo.name);
    void this.submit('', details);
  };

  // ---------- Display ----------

  display(): ReactNode {
    return (
      <section className="card" aria-labelledby="appliance-title">
        <h1 id="appliance-title">{MSG.appliance.title}</h1>
        {this.state.serverDown && <ServerNotice onRetry={this.retry} />}
        {this.state.error && <Alert kind="error">{this.state.error}</Alert>}
        {this.state.step === 'start' && this.displayStart()}
        {this.state.step === 'camera' && this.displayCamera()}
        {this.state.step === 'details' && this.displayDetails()}
        {this.state.step === 'done' && this.displayDone()}
      </section>
    );
  }

  private instructions(): ReactNode {
    return (
      <div className="instructions">
        <h2>{MSG.appliance.instructionsTitle}</h2>
        <ol>
          {MSG.appliance.instructions.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ol>
      </div>
    );
  }

  private fileInput(label: string): ReactNode {
    const error = this.state.fieldErrors.image;
    return (
      <div className={`field${error ? ' field-invalid' : ''}`}>
        <label htmlFor="photo">{label}</label>
        <input id="photo" name="photo" type="file" accept={RULES.photo.types.join(',')}
          aria-invalid={error ? true : undefined} aria-describedby={error ? 'photo-error' : undefined}
          onChange={(e) => void this.chooseFile(e.target.files?.[0])} />
        {error && <p className="field-error" id="photo-error">{error}</p>}
      </div>
    );
  }

  private displayStart(): ReactNode {
    return (
      <>
        {this.instructions()}
        <div className="consent" role="group" aria-labelledby="consent-title">
          <h2 id="consent-title">{MSG.appliance.consentTitle}</h2>
          <p>{MSG.appliance.consentBody}</p>
          <div className="actions">
            <button type="button" className="btn btn-primary" onClick={() => void this.requestCameraAccess()}>
              {MSG.appliance.allowCamera}
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => this.setState({ step: 'details', cameraMessage: '' })}>
              {MSG.appliance.uploadInstead}
            </button>
            <button type="button" className="btn btn-secondary" onClick={this.skipPhoto}>{MSG.appliance.skipPhoto}</button>
            <button type="button" className="btn btn-link" onClick={this.cancel}>{MSG.appliance.cancel}</button>
          </div>
        </div>
      </>
    );
  }

  private displayCamera(): ReactNode {
    const { captured, photoPreview } = this.state;
    return (
      <div className="camera" aria-labelledby="camera-title">
        <h2 id="camera-title">{MSG.appliance.cameraTitle}</h2>
        <p className="hint">{MSG.appliance.instructions[2]}</p>
        <video ref={this.videoRef} className={captured ? 'hidden' : 'camera-view'} playsInline muted aria-label={MSG.appliance.cameraTitle} />
        {captured && <img src={photoPreview} alt={MSG.appliance.photoPreview} className="photo-preview" />}
        <div className="actions">
          {!captured ? (
            <button type="button" className="btn btn-primary" onClick={() => void this.takePicture()}>{MSG.appliance.takePicture}</button>
          ) : (
            <>
              <button type="button" className="btn btn-primary" onClick={this.usePhoto}>{MSG.appliance.usePhoto}</button>
              <button type="button" className="btn btn-secondary" onClick={this.retake}>{MSG.appliance.retake}</button>
            </>
          )}
          <button type="button" className="btn btn-secondary" onClick={this.skipPhoto}>{MSG.appliance.skipPhoto}</button>
          <button type="button" className="btn btn-link" onClick={this.cancel}>{MSG.appliance.cancel}</button>
        </div>
      </div>
    );
  }

  private displayDetails(): ReactNode {
    const s = this.state;
    const fe = s.fieldErrors;
    return (
      <form onSubmit={this.onSubmit} noValidate aria-labelledby="details-title">
        <h2 id="details-title">{MSG.appliance.detailsTitle}</h2>
        {s.cameraMessage && <Alert kind="info">{s.cameraMessage}</Alert>}
        <div className="photo-row">
          {s.photo ? (
            <img src={s.photoPreview} alt={MSG.appliance.photoPreview} className="photo-preview"
              onError={(e) => (e.currentTarget.style.display = 'none')} />
          ) : (
            <p className="hint">{MSG.appliance.noPhoto}</p>
          )}
          {this.fileInput(MSG.appliance.photoFile)}
          {!s.cameraMessage && (
            <button type="button" className="btn btn-secondary" onClick={() => void this.requestCameraAccess()}>
              {MSG.appliance.allowCamera}
            </button>
          )}
        </div>
        <TextField id="name" label={MSG.appliance.name} value={s.name} error={fe.name} maxLength={200}
          onChange={(e) => this.setState({ name: e.target.value })} />
        <div className="grid-2">
          <TextField id="type" label={MSG.appliance.type} optional value={s.type} error={fe.type}
            onChange={(e) => this.setState({ type: e.target.value })} />
          <TextField id="brand" label={MSG.appliance.brand} optional value={s.brand} error={fe.brand}
            onChange={(e) => this.setState({ brand: e.target.value })} />
          <TextField id="model" label={MSG.appliance.model} optional value={s.model} error={fe.model}
            onChange={(e) => this.setState({ model: e.target.value })} />
          <TextField id="dateAcquired" label={MSG.appliance.dateAcquired} optional type="date" max={todayIso()}
            value={s.dateAcquired} error={fe.dateAcquired} onChange={(e) => this.setState({ dateAcquired: e.target.value })} />
        </div>
        <TextField id="warrantyMonths" label={MSG.appliance.warrantyMonths} inputMode="numeric" value={s.warrantyMonths}
          error={fe.warrantyMonths} hint={MSG.appliance.warrantyHint} onChange={(e) => this.setState({ warrantyMonths: e.target.value })} />
        <div className="actions">
          <button type="submit" className="btn btn-primary" disabled={s.busy}>{MSG.appliance.save}</button>
          <button type="button" className="btn btn-secondary" onClick={this.cancel}>{MSG.appliance.cancel}</button>
        </div>
      </form>
    );
  }

  private displayDone(): ReactNode {
    const id = this.state.savedId;
    return (
      <div>
        <Alert kind="success">
          {this.state.confirmation} <strong>{this.state.savedName}</strong>
        </Alert>
        <div className="actions">
          <Link to={`/schedule/new?applianceId=${encodeURIComponent(id)}`} className="btn btn-primary">{MSG.appliance.createSchedule}</Link>
          <Link to={`/diagnose?applianceId=${encodeURIComponent(id)}`} className="btn btn-secondary">{MSG.appliance.diagnose}</Link>
          <Link to="/dashboard" className="btn btn-secondary">{MSG.appliance.backToDashboard}</Link>
        </div>
      </div>
    );
  }
}

/** The form with the router props it needs (used by the routes in App.tsx). */
export const RoutedAddApplianceForm = withRouter<object>(AddApplianceForm);

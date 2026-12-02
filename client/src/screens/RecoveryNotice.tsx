// The password-recovery notice (password recovery is not part of this version).
import { Link } from 'react-router-dom';
import { MSG } from '../messages';

export function RecoveryNotice() {
  return (
    <section className="card card-narrow" aria-labelledby="recovery-title">
      <h1 id="recovery-title">{MSG.recovery.title}</h1>
      <p className="lead">{MSG.recovery.body}</p>
      <div className="actions">
        <Link to="/login" className="btn btn-primary">{MSG.recovery.back}</Link>
      </div>
    </section>
  );
}

// Messages shown above a form: errors, confirmations and the "server cannot be reached" notice.
import type { ReactNode } from 'react';
import { MSG } from '../messages';

export function Alert({ kind, children, id }: { kind: 'error' | 'success' | 'info' | 'warning'; children: ReactNode; id?: string }) {
  return (
    <div className={`alert alert-${kind}`} role={kind === 'error' ? 'alert' : 'status'} id={id} tabIndex={-1}>
      {children}
    </div>
  );
}

export function ServerNotice({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="alert alert-error" role="alert" data-testid="server-notice">
      {MSG.app.serverUnreachable}{' '}
      <a
        href="#retry"
        className="retry-link"
        onClick={(event) => {
          event.preventDefault();
          onRetry();
        }}
      >
        {MSG.app.retry}
      </a>
    </div>
  );
}

// A labelled form field with its hint and its error message. The wrong field is highlighted
// (aria-invalid) and its message is announced to screen readers.
import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { MSG } from '../messages';

interface Common {
  id: string;
  label: string;
  error?: string;
  hint?: ReactNode;
  optional?: boolean;
}

function describedBy(id: string, error?: string, hint?: ReactNode): string | undefined {
  const ids = [hint ? `${id}-hint` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ');
  return ids || undefined;
}

function Wrapper({ id, label, error, hint, optional, children }: Common & { children: ReactNode }) {
  return (
    <div className={`field${error ? ' field-invalid' : ''}`}>
      <label htmlFor={id}>
        {label}
        {optional && <span className="optional"> ({MSG.appliance.optional})</span>}
      </label>
      {hint && <p className="hint" id={`${id}-hint`}>{hint}</p>}
      {children}
      {error && (
        <p className="field-error" id={`${id}-error`}>
          {error}
        </p>
      )}
    </div>
  );
}

export function TextField(props: Common & InputHTMLAttributes<HTMLInputElement>) {
  const { id, label, error, hint, optional, ...input } = props;
  return (
    <Wrapper id={id} label={label} error={error} hint={hint} optional={optional}>
      <input id={id} name={id} aria-invalid={error ? true : undefined} aria-describedby={describedBy(id, error, hint)} {...input} />
    </Wrapper>
  );
}

export function TextArea(props: Common & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const { id, label, error, hint, optional, ...input } = props;
  return (
    <Wrapper id={id} label={label} error={error} hint={hint} optional={optional}>
      <textarea id={id} name={id} aria-invalid={error ? true : undefined} aria-describedby={describedBy(id, error, hint)} {...input} />
    </Wrapper>
  );
}

export function SelectField(props: Common & SelectHTMLAttributes<HTMLSelectElement> & { children: ReactNode }) {
  const { id, label, error, hint, optional, children, ...input } = props;
  return (
    <Wrapper id={id} label={label} error={error} hint={hint} optional={optional}>
      <select id={id} name={id} aria-invalid={error ? true : undefined} aria-describedby={describedBy(id, error, hint)} {...input}>
        {children}
      </select>
    </Wrapper>
  );
}

export function CheckboxField(props: { id: string; label: string; error?: string; checked: boolean; onChange: (checked: boolean) => void }) {
  const { id, label, error, checked, onChange } = props;
  return (
    <div className={`field field-checkbox${error ? ' field-invalid' : ''}`}>
      <input
        type="checkbox"
        id={id}
        name={id}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
      />
      <label htmlFor={id}>{label}</label>
      {error && (
        <p className="field-error" id={`${id}-error`}>
          {error}
        </p>
      )}
    </div>
  );
}

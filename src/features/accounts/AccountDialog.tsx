import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { useLanguage } from '../../i18n/language';

export default function AccountDialog({ title, busy, onDismiss, focusKey, focusHeading, step, description, children }: {
  title: string;
  busy: boolean;
  onDismiss(): void;
  focusKey?: string;
  focusHeading?: boolean;
  step?: number;
  description?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useLanguage();
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => {
      if (element?.open) element.close();
    };
  }, []);

  useLayoutEffect(() => {
    if (!dialog.current) return;
    dialog.current.scrollTop = 0;
    dialog.current.querySelector<HTMLElement>('[data-account-initial]')?.focus({ preventScroll: true });
  }, [focusKey, focusHeading]);

  function dismiss() {
    if (busy) return;
    dialog.current?.close();
    onDismiss();
  }

  return (
    <dialog ref={dialog} className="account-dialog" aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault(); dismiss(); }}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        if (event.clientX < bounds.left || event.clientX > bounds.right ||
          event.clientY < bounds.top || event.clientY > bounds.bottom) dismiss();
      }}>
      <div className="account-flow">
        <div className="account-dialog-heading">
          <h2 id={titleId} tabIndex={focusHeading ? -1 : undefined}
            data-account-initial={focusHeading ? '' : undefined}>{t(title)}</h2>
          <button className="account-close" type="button" aria-label={t('Close')} disabled={busy} onClick={dismiss}>
            <span aria-hidden="true">×</span>
          </button>
        </div>
        {step !== undefined && <p className="account-step">{t('Step {step} of 3', { step })}</p>}
        {description && <p className="account-copy">{description}</p>}
        {children}
      </div>
    </dialog>
  );
}

export function AccountFormActions({ busy, submit, kind, children }: {
  busy: boolean;
  submit: string;
  kind?: 'error' | 'success';
  children?: ReactNode;
}) {
  const { t } = useLanguage();
  return (
    <div className="account-form-actions">
      <div className="account-feedback" data-kind={kind} role={kind === 'error' ? 'alert' : 'status'}
        aria-atomic="true">{children}</div>
      <button className="account-primary" type="submit" disabled={busy}>{t(submit)}</button>
    </div>
  );
}

export function AccountEmailCopy({ template, email }: { template: string; email: string }) {
  const { t } = useLanguage();
  const [beforeEmail, afterEmail] = t(template).split('{email}');
  return <>{beforeEmail}<strong><bdi>{email}</bdi></strong>{afterEmail}</>;
}

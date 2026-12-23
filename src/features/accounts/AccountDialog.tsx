import { useId, useLayoutEffect, useRef, type MouseEvent, type ReactNode } from 'react';
import { useLanguage } from '../../i18n/language';
import CrossIcon from '../../ui/CrossIcon';

function isBackdrop({ target, currentTarget, clientX, clientY }: MouseEvent<HTMLDialogElement>) {
  if (target !== currentTarget) return false;
  const { left, right, top, bottom } = currentTarget.getBoundingClientRect();
  return clientX < left || clientX > right || clientY < top || clientY > bottom;
}

export interface AccountDialogProps {
  title: string;
  busy: boolean;
  suspended?: boolean;
  onDismiss(): void;
  onBack?(): void;
  focusKey?: string;
  focusHeading?: boolean;
  step?: number;
  description?: ReactNode;
  children: ReactNode;
}

export default function AccountDialog({ title, busy, suspended, onDismiss, onBack, focusKey, focusHeading, step, description, children }: AccountDialogProps) {
  const { t } = useLanguage();
  const titleId = useId();
  const descriptionId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const pressBeganOnBackdrop = useRef(false);

  useLayoutEffect(() => {
    const element = dialog.current;
    if (suspended) return;
    element?.showModal();
    return () => {
      if (element?.open) element.close();
    };
  }, [suspended]);

  useLayoutEffect(() => {
    if (suspended || !dialog.current) return;
    dialog.current.scrollTop = 0;
    dialog.current.querySelector<HTMLElement>('[data-account-initial]')?.focus();
  }, [focusKey, focusHeading, suspended]);

  function dismiss() {
    if (busy) return;
    if (onBack) {
      onBack();
      return;
    }
    dialog.current?.close();
    onDismiss();
  }

  return (
    <dialog ref={dialog} className="account-dialog" aria-labelledby={titleId} aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => { event.preventDefault(); dismiss(); }}
      onPointerDown={(event) => {
        if (event.isPrimary) pressBeganOnBackdrop.current = event.button === 0 && isBackdrop(event);
      }}
      onPointerCancel={(event) => { if (event.isPrimary) pressBeganOnBackdrop.current = false; }}
      onClick={(event) => {
        const beganOnBackdrop = pressBeganOnBackdrop.current;
        pressBeganOnBackdrop.current = false;
        if (event.detail > 0 && beganOnBackdrop && isBackdrop(event)) dismiss();
      }}>
      <div className="account-flow">
        <div className="account-dialog-heading">
          <h2 id={titleId} tabIndex={focusHeading ? -1 : undefined}
            data-account-initial={focusHeading ? '' : undefined}>{t(title)}</h2>
          <button className="account-close" type="button" aria-label={t('Close')} disabled={busy} onClick={dismiss}>
            <CrossIcon />
          </button>
        </div>
        {step !== undefined && <p className="account-step">{t('Step {step} of 3', { step })}</p>}
        {description && <p className="account-copy" id={descriptionId}>{description}</p>}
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

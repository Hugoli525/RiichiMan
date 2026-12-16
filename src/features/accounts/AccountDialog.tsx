import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { useLanguage } from '../../i18n/language';

export default function AccountDialog({ title, busy, onDismiss, focusKey, focusHeading, children }: {
  title: string;
  busy: boolean;
  onDismiss(): void;
  focusKey?: string;
  focusHeading?: boolean;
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
    dialog.current?.querySelector<HTMLElement>('[data-account-initial]')?.focus();
  }, [focusKey, focusHeading]);

  function dismiss() {
    if (busy) return;
    dialog.current?.close();
    onDismiss();
  }

  return (
    <dialog ref={dialog} className="account-dialog" aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault(); dismiss(); }}>
      <div className="account-flow">
        <div className="account-dialog-heading">
          <h2 id={titleId} tabIndex={focusHeading ? -1 : undefined}
            data-account-initial={focusHeading ? '' : undefined}>{t(title)}</h2>
          <button className="account-close" type="button" aria-label={t('Close')} disabled={busy} onClick={dismiss}>
            <span aria-hidden="true">×</span>
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

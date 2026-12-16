import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { useLanguage } from '../../i18n/language';

export default function AccountDialog({ title, busy, onDismiss, children }: {
  title: string;
  busy: boolean;
  onDismiss(): void;
  children: ReactNode;
}) {
  const { t } = useLanguage();
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    element?.querySelector<HTMLElement>('[data-account-initial]')?.focus();
    return () => {
      if (element?.open) element.close();
    };
  }, []);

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
          <h2 id={titleId}>{t(title)}</h2>
          <button className="account-close" type="button" aria-label={t('Close')} disabled={busy} onClick={dismiss}>
            <span aria-hidden="true">×</span>
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

import { useId, useLayoutEffect, useRef } from 'react';
import { useLanguage } from '../../i18n/language';
import PolicyContent from './PolicyContent';
import type { PublishedPolicy } from './policy-publication';

export default function FooterPolicyDialog({ title, policy, onDismiss }: {
  title: string;
  policy: PublishedPolicy;
  onDismiss(): void;
}) {
  const { t } = useLanguage();
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    heading.current?.focus();
    return () => {
      if (element?.open) element.close();
    };
  }, []);

  function dismiss() {
    dialog.current?.close();
    onDismiss();
  }

  return (
    <dialog className="footer-policy-dialog" ref={dialog} aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault(); dismiss(); }}>
      <div className="footer-policy-document">
        <h2 ref={heading} id={titleId} tabIndex={-1}>{t(title)}</h2>
        <PolicyContent policy={policy} />
      </div>
      <div className="footer-policy-actions">
        <button type="button" onClick={dismiss}>{t('Close')}</button>
      </div>
    </dialog>
  );
}

// Compare in-dialog reading and a layered policy reader on the real sign-up flow with ?variant=A or ?variant=B.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { LocalizedApp } from '../../App';
import { LanguageProvider, useLanguage, type Language } from '../../i18n/language';
import AccountDialog, { type AccountDialogProps } from './AccountDialog';
import AccountSignup from './AccountSignup';
import type { AccountAuth } from './account-client';
import './signup-policy-prototype.css';

type Variant = 'A' | 'B';
type PreviewStep = 'email' | 'details';
type Policy = 'privacy' | 'terms';
const policies: Policy[] = ['privacy', 'terms'];

async function unavailable(): Promise<never> {
  throw new Error('This preview does not connect to Accounts.');
}

const mockAuth: AccountAuth = {
  status: 'guest',
  signInWithPassword: unavailable,
  signOut: unavailable,
  async beginSignup() {},
  async verifyEmailCode() {},
  async resendEmailCode() {},
  finishSignup: unavailable,
  async getToken() { return null; },
};

const copy = {
  en: {
    privacy: { title: 'Privacy Policy', sections: [
      ['Account information', 'A RiichiMan Account uses an email address for verification and a Username and Nickname for your profile.'],
      ['Browser preferences', 'The calculator can remember your tile sorting preference, and RiichiMan can remember your selected language.'],
    ] },
    terms: { title: 'Terms of Service', sections: [
      ['Using RiichiMan', 'RiichiMan provides Japanese mahjong tools for learning and practice, including the score calculator.'],
      ['Your Account', 'You can sign in with your Username or verified email address.'],
    ] },
    sample: 'Sample policy text for the prototype.',
    back: 'Back to sign-up',
    reopen: 'Open sign-up preview',
    previews: ['A · Inside sign-up', 'B · Separate dialog'],
    steps: ['Email step', 'Account details'],
    previous: 'Previous layout',
    next: 'Next layout',
    controls: 'Prototype controls',
    language: 'Preview language',
    signIn: 'This preview shows the sign-up process.',
    submit: 'Preview complete. No account was created.',
  },
  'zh-Hant': {
    privacy: { title: '隱私權政策', sections: [
      ['帳號資料', 'RiichiMan 帳號使用電子郵件地址進行驗證，並以使用者名稱和暱稱建立個人資料。'],
      ['瀏覽器偏好設定', '計算器可以記住你的牌序設定。RiichiMan 也可以記住你選擇的語言。'],
    ] },
    terms: { title: '服務條款', sections: [
      ['使用 RiichiMan', 'RiichiMan 提供日本麻將的學習與練習工具，包括分數計算器。'],
      ['你的帳號', '你可以使用使用者名稱或已驗證的電子郵件地址登入。'],
    ] },
    sample: '這是原型中的政策示例文字。',
    back: '返回註冊',
    reopen: '開啟註冊預覽',
    previews: ['A · 在註冊視窗內閱讀', 'B · 在獨立視窗內閱讀'],
    steps: ['電子郵件步驟', '帳號資料'],
    previous: '上一個版面',
    next: '下一個版面',
    controls: '原型控制項',
    language: '預覽語言',
    signIn: '這個原型展示註冊流程。',
    submit: '預覽完成，沒有建立帳號。',
  },
} as const;

function SignupPolicyPreview() {
  const { language, selectLanguage } = useLanguage();
  const labels = copy[language];
  const [variant, setVariant] = useState<Variant>(() => new URLSearchParams(window.location.search).get('variant') === 'B' ? 'B' : 'A');
  const [stage, setStage] = useState<{ step: PreviewStep; revision: number }>(() => ({
    step: new URLSearchParams(window.location.search).get('step') === 'details' ? 'details' : 'email', revision: 0,
  }));
  const [open, setOpen] = useState(true);
  const [policy, setPolicy] = useState<Policy>();
  const [notice, setNotice] = useState<'signIn' | 'submit'>();
  const policyOpener = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);

  useLayoutEffect(() => {
    if (policy || !restoreFocus.current) return;
    restoreFocus.current = false;
    policyOpener.current?.focus();
  }, [policy]);

  function updateUrl(key: string, value: string) {
    const url = new URL(window.location.href);
    url.searchParams.set(key, value);
    window.history.replaceState(window.history.state, '', url);
  }

  function switchVariant() {
    const next = variant === 'A' ? 'B' : 'A';
    setVariant(next);
    updateUrl('variant', next);
  }

  useEffect(() => {
    function move(event: KeyboardEvent) {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
        || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')
        || (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable]'))) return;
      event.preventDefault();
      const next = variant === 'A' ? 'B' : 'A';
      setVariant(next);
      updateUrl('variant', next);
    }
    window.addEventListener('keydown', move);
    return () => window.removeEventListener('keydown', move);
  }, [variant]);

  function closePolicy() {
    restoreFocus.current = true;
    setPolicy(undefined);
  }

  function jump(step: PreviewStep) {
    setStage(({ revision }) => ({ step, revision: revision + 1 }));
    setPolicy(undefined);
    setNotice(undefined);
    setOpen(true);
    updateUrl('step', step);
  }

  function switcher(currentStep?: string) {
    return (
      <div className="signup-policy-switcher" role="group" aria-label={labels.controls}>
        <div className="signup-policy-variants">
          <button type="button" onClick={switchVariant} aria-label={labels.previous}>←</button>
          <strong aria-live="polite">{labels.previews[variant === 'A' ? 0 : 1]}</strong>
          <button type="button" onClick={switchVariant} aria-label={labels.next}>→</button>
        </div>
        <div className="signup-policy-preview-options">
          <button type="button" aria-pressed={currentStep === 'email'} onClick={() => jump('email')}>{labels.steps[0]}</button>
          <button type="button" aria-pressed={currentStep === 'details'} onClick={() => jump('details')}>{labels.steps[1]}</button>
          <select value={language} aria-label={labels.language} onChange={(event) => selectLanguage(event.target.value as Language)}>
            <option value="en">English</option>
            <option value="zh-Hant">繁體中文</option>
          </select>
        </div>
      </div>
    );
  }

  function renderPolicies() {
    return (
      <div className="signup-policy-links">
        {policies.map((item) => (
          <button key={item} type="button" aria-haspopup={variant === 'B' ? 'dialog' : undefined} onClick={(event) => {
            policyOpener.current = event.currentTarget;
            setPolicy(item);
          }}>{labels[item].title}</button>
        ))}
      </div>
    );
  }

  function renderDialog(props: AccountDialogProps) {
    const document = policy && labels[policy];
    const inline = document && variant === 'A';
    const layered = document && variant === 'B';
    const reader = document && (
      <section className={layered ? 'signup-policy-reader signup-policy-reader-layered' : 'signup-policy-reader'}>
        <p className="signup-policy-sample">{labels.sample}</p>
        {document.sections.map(([heading, paragraph]) => (
          <div key={heading}>
            <h3>{heading}</h3>
            <p>{paragraph}</p>
          </div>
        ))}
      </section>
    );

    return (
      <>
        <AccountDialog {...props} title={inline ? document.title : props.title}
          step={inline ? undefined : props.step} description={inline ? undefined : props.description}
          focusKey={inline ? policy : props.focusKey} focusHeading={Boolean(inline) || props.focusHeading}
          onBack={inline ? closePolicy : undefined}>
          <div hidden={Boolean(inline)}>{props.children}</div>
          {inline && <>{reader}<button className="account-secondary signup-policy-back" type="button" onClick={closePolicy}>{labels.back}</button></>}
          {notice && !inline && <p className="account-notice" role="status">{labels[notice]}</p>}
          {switcher(props.focusKey)}
        </AccountDialog>
        {layered && (
          <AccountDialog title={document.title} busy={false} focusHeading onDismiss={closePolicy}>
            {reader}
            {switcher(props.focusKey)}
          </AccountDialog>
        )}
      </>
    );
  }

  return (
    <>
      <LocalizedApp />
      {open ? (
        <AccountSignup key={stage.revision} auth={mockAuth} pendingProfile={null}
          returnLabel="Back to calculator" onSignIn={() => setNotice('signIn')} onDismiss={() => setOpen(false)}
          onPendingProfile={() => {}} onComplete={() => {}}
          prototype={{ initialStep: stage.step, renderDialog, renderPolicies, onSubmit: () => setNotice('submit') }} />
      ) : (
        <div className="signup-policy-reopen">
          <button className="account-primary" type="button" onClick={() => jump(stage.step)}>{labels.reopen}</button>
          {switcher()}
        </div>
      )}
    </>
  );
}

export default function SignupPolicyPrototype() {
  return <LanguageProvider><SignupPolicyPreview /></LanguageProvider>;
}

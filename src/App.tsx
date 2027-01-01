import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEventHandler,
  type MouseEventHandler,
} from 'react';
import { BrowserRouter, Link, matchPath, NavLink, Route, Routes, useLocation } from 'react-router';
import ChinitsuPractice from './features/chinitsu-practice/ChinitsuPractice';
import LanguageSelector from './i18n/LanguageSelector';
import AccountControls from './features/accounts/AccountControls';
import type { AccountAuth } from './features/accounts/account-client';
import { PublishedPoliciesContext } from './features/policies/policy-context';
import { publishedPolicies, type PublishedPolicies } from './features/policies/policy-publication';
import PracticeNavigation from './PracticeNavigation';
import SiteFooter from './SiteFooter';
import ScoreCalculator from './features/score-calculator/ScoreCalculator';
import ScoringTables from './features/scoring-tables/ScoringTables';
import YakuReference from './features/yaku-reference/YakuReference';
import { LanguageProvider, useLanguage } from './i18n/language';
import CrossIcon from './ui/CrossIcon';
import './styles.css';
import './features/score-calculator/score-calculator.css';

const scoreCalculator = { path: '/', label: 'Score Calculator', screen: <ScoreCalculator /> };
const scoringTables = { path: '/scoring-tables', label: 'Scoring Tables', screen: <ScoringTables /> };
const yakuReference = { path: '/yaku', label: 'Yaku', screen: <YakuReference /> };
const practiceTools = [
  { path: '/practice/chinitsu', label: 'Chinitsu Practice', screen: <ChinitsuPractice /> },
];
const tools = [scoreCalculator, ...practiceTools, scoringTables, yakuReference];
const narrowNavigation = '(max-width: 560px), (max-width: 35em)';
const narrowAccountNavigation = '(max-width: 620px), (max-width: 38.75em)';

const keepPickerFocusVisible: KeyboardEventHandler<HTMLDivElement> = ({ key, target }) => {
  if (!(target instanceof HTMLOptionElement) || !['ArrowDown', 'ArrowUp', 'Home', 'End', 'PageUp', 'PageDown'].includes(key)) return;

  // Let the browser finish scrolling the picker before checking the focused option.
  setTimeout(() => {
    if (document.activeElement !== target) return;
    const { left, right, top, bottom } = target.getBoundingClientRect();
    if (document.elementFromPoint((left + right) / 2, (top + bottom) / 2) === target) return;
    const scrollOptions = { block: 'nearest', inline: 'nearest', container: 'nearest' } as const;
    target.scrollIntoView(scrollOptions);
  });
};

function isPracticePath(pathname: string) {
  return practiceTools.some(({ path }) => Boolean(matchPath(path, pathname)));
}

function Brand({ onClick }: { onClick?: MouseEventHandler<HTMLAnchorElement> }) {
  return (
    <Link className="brand" to="/" onClick={onClick}>
      <img src="/riichiman.png" alt="" width={32} height={32} />
      RiichiMan
    </Link>
  );
}

function SiteHeader({ pathname, accountAuth, onAccountNotice }: {
  pathname: string;
  accountAuth?: AccountAuth;
  onAccountNotice(message: string): void;
}) {
  const { t } = useLanguage();
  const header = useRef<HTMLElement>(null);
  const navigationQuery = accountAuth ? narrowAccountNavigation : narrowNavigation;
  const usesSidebar = useCallback(() => window.matchMedia?.(navigationQuery).matches ?? false, [navigationQuery]);
  const focusAfterResize = useRef<'language' | 'navigation' | null>(null);
  const subscribeToWidth = useCallback((onChange: () => void) => {
    const media = window.matchMedia?.(navigationQuery);
    function onWidthChange() {
      const focused = document.activeElement;
      if (focused?.closest('.language-selector')) focusAfterResize.current = 'language';
      else if (focused?.closest('.desktop-navigation, .mobile-menu-toggle, .mobile-sidebar')) {
        focusAfterResize.current = 'navigation';
      }
      onChange();
    }
    media?.addEventListener('change', onWidthChange);
    return () => media?.removeEventListener('change', onWidthChange);
  }, [navigationQuery]);
  const compact = useSyncExternalStore(subscribeToWidth, usesSidebar);

  useLayoutEffect(() => {
    const previousFocus = focusAfterResize.current;
    focusAfterResize.current = null;
    if (!previousFocus) return;

    const brand = header.current?.querySelector<HTMLElement>('.brand');
    const navigationSelector = compact
      ? '.mobile-menu-toggle'
      : '.desktop-navigation > [aria-current="page"], .practice-navigation > [data-active="true"]';
    const focusSelector = previousFocus === 'language' ? '.language-trigger' : navigationSelector;
    const nextFocus = header.current?.querySelector<HTMLElement>(focusSelector) ?? brand;
    nextFocus?.focus({ preventScroll: true });
  }, [compact]);

  const [level, setLevel] = useState<'closed' | 'main' | 'practice'>('closed');
  const open = level !== 'closed';
  const menuId = useId();
  const menuButton = useRef<HTMLButtonElement>(null);
  const practiceButton = useRef<HTMLButtonElement>(null);
  const backButton = useRef<HTMLButtonElement>(null);
  const wasInPractice = useRef(false);

  useLayoutEffect(() => {
    setLevel('closed');
  }, [compact, pathname]);

  useLayoutEffect(() => {
    const returningFromPractice = wasInPractice.current;
    wasInPractice.current = level === 'practice';
    if (level === 'practice') backButton.current?.focus();
    if (level === 'main' && returningFromPractice) practiceButton.current?.focus();
  }, [level]);

  function dismiss() {
    setLevel('closed');
    menuButton.current?.focus();
  }

  const dismissOnCurrentLink: MouseEventHandler<HTMLAnchorElement> = (event) => {
    if (compact && open && event.currentTarget.pathname === pathname && event.button === 0 &&
        !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey) {
      dismiss();
    }
  };

  function sidebarLink({ path, label }: { path: string; label: string }) {
    return (
      <Link to={path} aria-current={matchPath(path, pathname) ? 'page' : undefined} onClick={dismissOnCurrentLink}>
        {t(label)}
      </Link>
    );
  }

  return (
    <header
      ref={header}
      className={compact ? 'topbar mobile-topbar' : 'topbar'}
      onClick={(event) => {
        if (compact && open && event.target instanceof Element && event.target.closest('.header-utilities')) {
          setLevel('closed');
        }
        if (compact && open && (event.target === event.currentTarget ||
            (event.target instanceof Element && event.target.matches('.topbar-inner')))) {
          dismiss();
        }
      }}
      onKeyDown={(event) => {
        if (compact && open && event.key === 'Escape') dismiss();
      }}
      onBlur={(event) => {
        if (compact && open && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) {
          setLevel('closed');
        }
      }}
    >
      <div className="topbar-inner">
        {compact && (
          <>
            <button
              ref={menuButton}
              type="button"
              className="mobile-menu-toggle"
              aria-label={t('Menu')}
              aria-expanded={open}
              aria-controls={menuId}
              onClick={(event) => {
                event.currentTarget.focus();
                setLevel(open ? 'closed' : 'main');
              }}
            >
              <span aria-hidden="true" />
            </button>
            {open && <div className="navigation-backdrop" aria-hidden="true" onClick={dismiss} />}
            <nav id={menuId} className="mobile-sidebar" aria-label={t('Main navigation')} hidden={!open}>
              {level === 'practice' ? (
                <>
                  <button ref={backButton} type="button" onClick={() => setLevel('main')}>{t('< Back')}</button>
                  <ul className="sidebar-practice-list">
                    {practiceTools.map((tool) => <li key={tool.path}>{sidebarLink(tool)}</li>)}
                  </ul>
                </>
              ) : (
                <>
                  {sidebarLink(scoreCalculator)}
                  <button
                    ref={practiceButton}
                    type="button"
                    data-active={isPracticePath(pathname)}
                    onClick={() => setLevel('practice')}
                  >
                    {t('Practice')}
                    <span className="practice-nav-chevron" aria-hidden="true" />
                  </button>
                  {sidebarLink(scoringTables)}
                  {sidebarLink(yakuReference)}
                </>
              )}
            </nav>
          </>
        )}
        <Brand onClick={dismissOnCurrentLink} />
        {!compact && (
          <nav className="desktop-navigation" aria-label={t('Main navigation')}>
            <NavLink to={scoreCalculator.path} end>{t(scoreCalculator.label)}</NavLink>
            <PracticeNavigation key={pathname} tools={practiceTools} active={isPracticePath(pathname)} />
            <NavLink to={scoringTables.path} end>{t(scoringTables.label)}</NavLink>
            <NavLink to={yakuReference.path} end>{t(yakuReference.label)}</NavLink>
          </nav>
        )}
        <div className="header-utilities">
          {accountAuth && <AccountControls auth={accountAuth} onNotice={onAccountNotice} pathname={pathname} />}
          <LanguageSelector key={`${pathname}:${compact}`} />
        </div>
      </div>
    </header>
  );
}

function SiteLayout({ accountAuth }: { accountAuth?: AccountAuth }) {
  const { t } = useLanguage();
  const { pathname } = useLocation();
  const previousPath = useRef(pathname);
  const main = useRef<HTMLElement>(null);
  const [accountNotice, setAccountNotice] = useState('');

  useEffect(() => {
    const tool = tools.find(({ path }) => matchPath(path, pathname));
    document.title = `${t(tool?.label ?? 'Page not found')} | RiichiMan`;
    document.querySelector('meta[name="description"]')
      ?.setAttribute('content', t('Build a riichi mahjong hand by selecting tiles.'));
    if (previousPath.current !== pathname) {
      setAccountNotice('');
      main.current?.focus({ preventScroll: true });
      document.documentElement.scrollTop = 0;
      previousPath.current = pathname;
    }
  }, [pathname, t]);

  return (
    <div
      className={matchPath(scoreCalculator.path, pathname) ? 'page-shell score-calculator-page' : 'page-shell'}
      onKeyUp={keepPickerFocusVisible}
    >
      <SiteHeader pathname={pathname} accountAuth={accountAuth} onAccountNotice={setAccountNotice} />
      <main ref={main} tabIndex={-1}>
        {accountAuth && (
          <div className={accountNotice ? 'account-notice account-toast' : undefined}>
            <p className="account-toast-message" role="status">{accountNotice && t(accountNotice)}</p>
            {accountNotice && (
              <button className="account-toast-close" type="button" aria-label={t('Dismiss account status')}
                onClick={() => {
                  setAccountNotice('');
                  main.current?.focus({ preventScroll: true });
                }}>
                <CrossIcon />
              </button>
            )}
          </div>
        )}
        <Routes>
          {tools.map(({ path, screen }) => <Route key={path} path={path} element={screen} />)}
          <Route path="*" element={<section className="intro"><h1>{t('Page not found')}</h1></section>} />
        </Routes>
      </main>
      <SiteFooter tools={tools} onCloseDirectPolicy={() => main.current?.focus({ preventScroll: true })} />
    </div>
  );
}

type AppProps = { accountAuth?: AccountAuth; policies?: PublishedPolicies };

export function LocalizedApp({ accountAuth, policies = publishedPolicies }: AppProps) {
  return (
    <PublishedPoliciesContext.Provider value={policies}>
      <BrowserRouter>
        <SiteLayout accountAuth={accountAuth} />
      </BrowserRouter>
    </PublishedPoliciesContext.Provider>
  );
}

export default function App(props: AppProps) {
  return <LanguageProvider><LocalizedApp {...props} /></LanguageProvider>;
}

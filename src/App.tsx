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
  type RefObject,
} from 'react';
import { BrowserRouter, Link, matchPath, NavLink, Route, Routes, useLocation } from 'react-router';
import ChinitsuPractice from './features/chinitsu-practice/ChinitsuPractice';
import LanguageSelector from './i18n/LanguageSelector';
import AccountControls from './features/accounts/AccountControls';
import type { AccountAuth } from './features/accounts/account-client';
import PracticeNavigation from './PracticeNavigation';
import ScoreCalculator from './features/score-calculator/ScoreCalculator';
import ScoringTables from './features/scoring-tables/ScoringTables';
import YakuReference from './features/yaku-reference/YakuReference';
import { LanguageProvider, useLanguage } from './i18n/language';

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
      <span className="brand-mark" aria-hidden="true">萬</span>
      RiichiMan
    </Link>
  );
}

function MobileHeader({ pathname, header, accountAuth }: {
  pathname: string;
  header: RefObject<HTMLElement | null>;
  accountAuth?: AccountAuth;
}) {
  const { t } = useLanguage();
  const [level, setLevel] = useState<'closed' | 'main' | 'practice'>('closed');
  const open = level !== 'closed';
  const menuId = useId();
  const menuButton = useRef<HTMLButtonElement>(null);
  const practiceButton = useRef<HTMLButtonElement>(null);
  const backButton = useRef<HTMLButtonElement>(null);
  const wasInPractice = useRef(false);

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
    if (open && event.currentTarget.pathname === pathname && event.button === 0 &&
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
      className="topbar mobile-topbar"
      onClick={(event) => {
        if (open && event.target instanceof Element && event.target.closest('.header-utilities')) {
          setLevel('closed');
        }
        if (open && (event.target === event.currentTarget ||
            (event.target instanceof Element && event.target.matches('.topbar-inner')))) {
          dismiss();
        }
      }}
      onKeyDown={(event) => {
        if (open && event.key === 'Escape') dismiss();
      }}
      onBlur={(event) => {
        if (open && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) {
          setLevel('closed');
        }
      }}
    >
      <div className="topbar-inner">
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
        <Brand onClick={dismissOnCurrentLink} />
        <HeaderUtilities accountAuth={accountAuth} />
      </div>
    </header>
  );
}

function HeaderUtilities({ accountAuth }: { accountAuth?: AccountAuth }) {
  return (
    <div className="header-utilities">
      {accountAuth && <AccountControls auth={accountAuth} />}
      <LanguageSelector />
    </div>
  );
}

function SiteHeader({ pathname, accountAuth }: { pathname: string; accountAuth?: AccountAuth }) {
  const { t } = useLanguage();
  const header = useRef<HTMLElement>(null);
  const navigationQuery = accountAuth ? narrowAccountNavigation : narrowNavigation;
  const usesSidebar = useCallback(() => window.matchMedia?.(navigationQuery).matches ?? false, [navigationQuery]);
  const focusAfterResize = useRef<'brand' | 'language' | 'account' | 'navigation' | null>(null);
  const subscribeToWidth = useCallback((onChange: () => void) => {
    const media = window.matchMedia?.(navigationQuery);
    function onWidthChange() {
      const focused = document.activeElement;
      if (focused && header.current?.contains(focused)) {
        focusAfterResize.current = focused.matches('.brand') ? 'brand'
          : focused.closest('.language-selector') ? 'language'
          : focused.closest('.account-control') ? 'account' : 'navigation';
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
    const focusSelector = previousFocus === 'brand' ? '.brand'
      : previousFocus === 'language' ? '.language-trigger'
      : previousFocus === 'account' ? '.account-trigger' : navigationSelector;
    const nextFocus = header.current?.querySelector<HTMLElement>(focusSelector) ?? brand;
    nextFocus?.focus({ preventScroll: true });
  }, [compact]);

  if (compact) return <MobileHeader key={pathname} pathname={pathname} header={header} accountAuth={accountAuth} />;

  return (
    <header ref={header} className="topbar">
      <div className="topbar-inner">
        <Brand />
        <nav className="desktop-navigation" aria-label={t('Main navigation')}>
          <NavLink to={scoreCalculator.path} end>{t(scoreCalculator.label)}</NavLink>
          <PracticeNavigation key={pathname} tools={practiceTools} active={isPracticePath(pathname)} />
          <NavLink to={scoringTables.path} end>{t(scoringTables.label)}</NavLink>
          <NavLink to={yakuReference.path} end>{t(yakuReference.label)}</NavLink>
        </nav>
        <HeaderUtilities key={pathname} accountAuth={accountAuth} />
      </div>
    </header>
  );
}

function SiteLayout({ accountAuth }: { accountAuth?: AccountAuth }) {
  const { t } = useLanguage();
  const { pathname } = useLocation();
  const previousPath = useRef(pathname);
  const main = useRef<HTMLElement>(null);

  useEffect(() => {
    const tool = tools.find(({ path }) => matchPath(path, pathname));
    document.title = `${t(tool?.label ?? 'Page not found')} | RiichiMan`;
    document.querySelector('meta[name="description"]')
      ?.setAttribute('content', t('Build a riichi mahjong hand by selecting tiles.'));
    if (previousPath.current !== pathname) {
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
      <SiteHeader pathname={pathname} accountAuth={accountAuth} />
      <main ref={main} tabIndex={-1}>
        <Routes>
          {tools.map(({ path, screen }) => <Route key={path} path={path} element={screen} />)}
          <Route path="*" element={<section className="intro"><h1>{t('Page not found')}</h1></section>} />
        </Routes>
      </main>
      <footer className="page-footer">
        <span>RiichiMan</span>
        <span>{t('Japanese mahjong')}</span>
      </footer>
    </div>
  );
}

export default function App({ accountAuth }: { accountAuth?: AccountAuth }) {
  return (
    <LanguageProvider>
      <BrowserRouter>
        <SiteLayout accountAuth={accountAuth} />
      </BrowserRouter>
    </LanguageProvider>
  );
}

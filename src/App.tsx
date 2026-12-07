import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEventHandler,
  type RefObject,
} from 'react';
import { BrowserRouter, Link, matchPath, NavLink, Route, Routes, useLocation } from 'react-router';
import ChinitsuPractice from './ChinitsuPractice';
import PracticeNavigation from './PracticeNavigation';
import ScoreCalculator from './ScoreCalculator';
import ScoringTables from './ScoringTables';

const scoreCalculator = { path: '/', label: 'Score Calculator', screen: <ScoreCalculator /> };
const scoringTables = { path: '/scoring-tables', label: 'Scoring Tables', screen: <ScoringTables /> };
const practiceTools = [
  { path: '/practice/chinitsu', label: 'Chinitsu Practice', screen: <ChinitsuPractice /> },
];
const tools = [scoreCalculator, ...practiceTools, scoringTables];
const narrowNavigation = '(max-width: 560px)';

function usesSidebar() {
  return window.matchMedia?.(narrowNavigation).matches ?? false;
}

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

function MobileHeader({ pathname, header }: { pathname: string; header: RefObject<HTMLElement | null> }) {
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
        {label}
      </Link>
    );
  }

  return (
    <header
      ref={header}
      className="topbar mobile-topbar"
      onClick={(event) => {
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
          aria-label="Menu"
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
        <nav id={menuId} className="mobile-sidebar" aria-label="Main navigation" hidden={!open}>
          {level === 'practice' ? (
            <>
              <button ref={backButton} type="button" onClick={() => setLevel('main')}>&lt; Back</button>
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
                Practice
                <span className="practice-nav-chevron" aria-hidden="true" />
              </button>
              {sidebarLink(scoringTables)}
            </>
          )}
        </nav>
        <Brand onClick={dismissOnCurrentLink} />
      </div>
    </header>
  );
}

function SiteHeader({ pathname }: { pathname: string }) {
  const header = useRef<HTMLElement>(null);
  const focusAfterResize = useRef<'brand' | 'navigation' | null>(null);
  const subscribeToWidth = useCallback((onChange: () => void) => {
    const media = window.matchMedia?.(narrowNavigation);
    function onWidthChange() {
      const focused = document.activeElement;
      if (focused && header.current?.contains(focused)) {
        focusAfterResize.current = focused.matches('.brand') ? 'brand' : 'navigation';
      }
      onChange();
    }
    media?.addEventListener('change', onWidthChange);
    return () => media?.removeEventListener('change', onWidthChange);
  }, []);
  const compact = useSyncExternalStore(subscribeToWidth, usesSidebar);

  useLayoutEffect(() => {
    const previousFocus = focusAfterResize.current;
    focusAfterResize.current = null;
    if (!previousFocus) return;

    const brand = header.current?.querySelector<HTMLElement>('.brand');
    const navigationSelector = compact
      ? '.mobile-menu-toggle'
      : '.desktop-navigation > [aria-current="page"], .practice-navigation > [data-active="true"]';
    const nextFocus = previousFocus === 'brand'
      ? brand
      : header.current?.querySelector<HTMLElement>(navigationSelector) ?? brand;
    nextFocus?.focus({ preventScroll: true });
  }, [compact]);

  if (compact) return <MobileHeader key={pathname} pathname={pathname} header={header} />;

  return (
    <header ref={header} className="topbar">
      <div className="topbar-inner">
        <Brand />
        <nav className="desktop-navigation" aria-label="Main navigation">
          <NavLink to={scoreCalculator.path} end>{scoreCalculator.label}</NavLink>
          <PracticeNavigation key={pathname} tools={practiceTools} active={isPracticePath(pathname)} />
          <NavLink to={scoringTables.path} end>{scoringTables.label}</NavLink>
        </nav>
      </div>
    </header>
  );
}

function SiteLayout() {
  const { pathname } = useLocation();
  const previousPath = useRef(pathname);
  const main = useRef<HTMLElement>(null);

  useEffect(() => {
    const tool = tools.find(({ path }) => matchPath(path, pathname));
    document.title = `${tool?.label ?? 'Page not found'} | RiichiMan`;
    if (previousPath.current !== pathname) {
      main.current?.focus({ preventScroll: true });
      document.documentElement.scrollTop = 0;
      previousPath.current = pathname;
    }
  }, [pathname]);

  return (
    <div className="page-shell">
      <SiteHeader pathname={pathname} />
      <main ref={main} tabIndex={-1}>
        <Routes>
          {tools.map(({ path, screen }) => <Route key={path} path={path} element={screen} />)}
          <Route path="*" element={<section className="intro"><h1>Page not found</h1></section>} />
        </Routes>
      </main>
      <footer className="page-footer">
        <span>RiichiMan</span>
        <span>Japanese mahjong</span>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <SiteLayout />
    </BrowserRouter>
  );
}

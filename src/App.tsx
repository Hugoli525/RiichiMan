import { useEffect, useRef } from 'react';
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
      <header className="topbar">
        <Link className="brand" to="/">
          <span className="brand-mark" aria-hidden="true">萬</span>
          RiichiMan
        </Link>
        <nav aria-label="Main navigation">
          <NavLink to={scoreCalculator.path} end>{scoreCalculator.label}</NavLink>
          <PracticeNavigation
            key={pathname}
            tools={practiceTools}
            active={practiceTools.some(({ path }) => Boolean(matchPath(path, pathname)))}
          />
          <NavLink to={scoringTables.path} end>{scoringTables.label}</NavLink>
        </nav>
      </header>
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

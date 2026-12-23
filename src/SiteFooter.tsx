import { useId } from 'react';
import { Link, matchPath, useLocation } from 'react-router';
import { useLanguage } from './i18n/language';

export default function SiteFooter({ tools }: { tools: readonly { path: string; label: string }[] }) {
  const { t } = useLanguage();
  const { pathname } = useLocation();
  const toolsHeading = useId();

  return (
    <footer className="page-footer">
      <p className="footer-copyright">© 2026 RiichiMan</p>
      <nav aria-labelledby={toolsHeading}>
        <h2 id={toolsHeading}>{t('Tools')}</h2>
        <ul>
          {tools.map(({ path, label }) => (
            <li key={path}>
              <Link to={path} aria-current={matchPath(path, pathname) ? 'page' : undefined}>{t(label)}</Link>
            </li>
          ))}
        </ul>
      </nav>
    </footer>
  );
}

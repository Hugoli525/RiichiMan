import { useEffect, useId, useState, type MouseEvent } from 'react';
import { Link, matchPath, useLocation, useNavigate } from 'react-router';
import FooterPolicyDialog from './features/policies/FooterPolicyDialog';
import { usePublishedPolicies } from './features/policies/policy-context';
import { policyTitles, type PolicyKind } from './features/policies/policy-publication';
import { useLanguage } from './i18n/language';

export default function SiteFooter({ tools, onCloseDirectPolicy }: {
  tools: readonly { path: string; label: string }[];
  onCloseDirectPolicy(): void;
}) {
  const { t } = useLanguage();
  const { pathname, search, hash, key } = useLocation();
  const navigate = useNavigate();
  const toolsHeading = useId();
  const policiesHeading = useId();
  const policies = usePublishedPolicies();
  const availablePolicies = (['privacy', 'terms'] as const).filter(kind => policies[kind]);
  const [opened, setOpened] = useState<{ kind: PolicyKind; opener: HTMLAnchorElement; locationKey: string } | null>(null);
  const params = new URLSearchParams(search);
  const directPolicy = pathname === '/' ? availablePolicies.find(kind => kind === params.get('policy')) : undefined;
  const footerPolicy = opened?.locationKey === key ? opened : null;
  const selectedPolicy = footerPolicy?.kind ?? directPolicy;
  const policy = selectedPolicy && policies[selectedPolicy];

  useEffect(() => {
    if (opened && opened.locationKey !== key) setOpened(null);
  }, [key, opened]);

  function openPolicy(event: MouseEvent<HTMLAnchorElement>, kind: PolicyKind) {
    if (event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    setOpened({ kind, opener: event.currentTarget, locationKey: key });
  }

  function closePolicy() {
    if (footerPolicy) {
      setOpened(null);
      footerPolicy.opener.focus({ preventScroll: true });
    } else {
      params.delete('policy');
      void navigate({ pathname, search: params.toString(), hash }, { replace: true });
      onCloseDirectPolicy();
    }
  }

  return (
    <>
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
        {availablePolicies.length > 0 && (
          <nav aria-labelledby={policiesHeading}>
            <h2 id={policiesHeading}>{t('Site policies')}</h2>
            <ul>
              {availablePolicies.map(kind => (
                <li key={kind}>
                  <Link to={`/?policy=${kind}`} aria-haspopup="dialog" onClick={event => openPolicy(event, kind)}>
                    {t(policyTitles[kind])}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </footer>
      {selectedPolicy && policy && (
        <FooterPolicyDialog key={selectedPolicy} title={policyTitles[selectedPolicy]}
          policy={policy} onDismiss={closePolicy} />
      )}
    </>
  );
}

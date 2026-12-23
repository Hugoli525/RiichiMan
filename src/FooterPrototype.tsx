// Compare compact rows and labeled columns on the existing tool pages via ?variant=A or ?variant=B.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { useLanguage } from './i18n/language';
import './footer-prototype.css';

type FooterContent = { tools: ReactNode; policies: ReactNode };

const publicationStates = [
  { value: 'both', label: 'Both published', links: ['Privacy Policy', 'Terms of Service'] },
  { value: 'privacy', label: 'Privacy Policy only', links: ['Privacy Policy'] },
  { value: 'terms', label: 'Terms of Service only', links: ['Terms of Service'] },
  { value: 'none', label: 'Neither published', links: [] },
] as const;

function CompactRows({ tools, policies }: FooterContent) {
  return (
    <footer id="footer-preview" className="page-footer footer-prototype footer-prototype-rows" tabIndex={-1}>
      <nav aria-label="Tools"><ul>{tools}</ul></nav>
      <div className="footer-prototype-details">
        <p className="footer-prototype-copyright">© RiichiMan</p>
        {policies && <nav aria-label="Site policies"><ul>{policies}</ul></nav>}
      </div>
    </footer>
  );
}

function LabeledColumns({ tools, policies }: FooterContent) {
  return (
    <footer id="footer-preview" className="page-footer footer-prototype footer-prototype-columns" tabIndex={-1}>
      <p className="footer-prototype-copyright">© RiichiMan</p>
      <nav aria-labelledby="footer-prototype-tools-heading">
        <h2 id="footer-prototype-tools-heading">Tools</h2>
        <ul>{tools}</ul>
      </nav>
      {policies && (
        <nav aria-labelledby="footer-prototype-policies-heading">
          <h2 id="footer-prototype-policies-heading">Site policies</h2>
          <ul>{policies}</ul>
        </nav>
      )}
    </footer>
  );
}

function PrototypeSwitcher({ variant, publication, switchVariant, setPublication }: {
  variant: 'A' | 'B';
  publication: string;
  switchVariant: () => void;
  setPublication: (value: string) => void;
}) {
  useEffect(() => {
    function handleArrow(event: KeyboardEvent) {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
          !['ArrowLeft', 'ArrowRight'].includes(event.key) ||
          (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable], dialog'))) return;
      event.preventDefault();
      switchVariant();
    }

    window.addEventListener('keydown', handleArrow);
    return () => window.removeEventListener('keydown', handleArrow);
  }, [switchVariant]);

  return (
    <aside className="footer-prototype-switcher" aria-label="Footer prototype controls">
      <div className="footer-prototype-switcher-variants">
        <button type="button" aria-label="Previous footer layout" onClick={switchVariant}>←</button>
        <span aria-live="polite">{variant === 'A' ? 'A · Compact rows' : 'B · Labeled columns'}</span>
        <button type="button" aria-label="Next footer layout" onClick={switchVariant}>→</button>
      </div>
      <div className="footer-prototype-switcher-settings">
        <a href="#footer-preview">Jump to footer</a>
        <select aria-label="Policy publication" value={publication} onChange={event => setPublication(event.target.value)}>
          {publicationStates.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
    </aside>
  );
}

export default function FooterPrototype({ tools }: { tools: { path: string; label: string }[] }) {
  const { t } = useLanguage();
  const { pathname, search, hash } = useLocation();
  const [params, setParams] = useSearchParams();
  const variant = params.get('variant') === 'B' ? 'B' : 'A';
  const publication = publicationStates.find(({ value }) => value === params.get('policies')) ?? publicationStates[0];
  const [selectedPolicy, setSelectedPolicy] = useState('');
  const policyDialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (hash === '#footer-preview') {
      document.getElementById('footer-preview')?.scrollIntoView({ block: 'end' });
    }
  }, [hash]);

  useEffect(() => {
    if (selectedPolicy) policyDialog.current?.showModal();
  }, [selectedPolicy]);

  const updateParam = useCallback((key: string, value: string) => {
    const next = new URLSearchParams(search);
    next.set(key, value);
    // The existing page stays mounted, so changing the preview keeps the footer in view.
    setParams(next, { replace: true, preventScrollReset: true });
  }, [search, setParams]);

  const switchVariant = useCallback(() => updateParam('variant', variant === 'A' ? 'B' : 'A'), [updateParam, variant]);

  const links = tools.map(({ path, label }) => (
    <li key={path}>
      <Link to={{ pathname: path, search }} aria-current={path === pathname ? 'page' : undefined}>{t(label)}</Link>
    </li>
  ));

  const policies = publication.links.length === 0 ? null : publication.links.map(policy => (
    <li key={policy}>
      <button type="button" aria-haspopup="dialog" onClick={() => setSelectedPolicy(policy)}>{policy}</button>
    </li>
  ));

  return (
    <>
      {variant === 'A' ? <CompactRows tools={links} policies={policies} /> : <LabeledColumns tools={links} policies={policies} />}
      <dialog ref={policyDialog} className="footer-prototype-dialog" aria-labelledby="footer-prototype-policy-title"
        onClose={() => setSelectedPolicy('')}>
        <h2 id="footer-prototype-policy-title">{selectedPolicy}</h2>
        <p>This policy page is a placeholder for the footer prototype.</p>
        <form method="dialog"><button type="submit">Close</button></form>
      </dialog>
      <PrototypeSwitcher
        variant={variant}
        publication={publication.value}
        switchVariant={switchVariant}
        setPublication={value => updateParam('policies', value)}
      />
    </>
  );
}

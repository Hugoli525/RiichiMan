import { useEffect, useId, useRef, useState } from 'react';
import { navigateDropdown } from '../navigateDropdown';
import { languageNames, useLanguage, type Language } from './language';

const languages = Object.keys(languageNames) as Language[];

export default function LanguageSelector() {
  const { language, t, selectLanguage } = useLanguage();
  const [open, setOpen] = useState(false);
  const selector = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const optionsId = useId();

  useEffect(() => {
    if (!open) return;

    function closeOutside(event: PointerEvent) {
      if (event.target instanceof Node && !selector.current?.contains(event.target)) setOpen(false);
    }

    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [open]);

  function closeAndFocus() {
    setOpen(false);
    trigger.current?.focus();
  }

  return (
    <div
      ref={selector}
      className="language-selector"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (open && event.key === 'Escape') {
          event.stopPropagation();
          closeAndFocus();
          return;
        }
        navigateDropdown(event, list.current);
      }}
    >
      <button
        ref={trigger}
        type="button"
        className="language-trigger"
        aria-label={t('Language')}
        aria-expanded={open}
        aria-controls={optionsId}
        onClick={() => setOpen(!open)}
      >
        <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <ellipse cx="12" cy="12" rx="4" ry="9" />
          <path d="M3 12h18" />
        </svg>
      </button>
      <ul ref={list} className="language-options" id={optionsId} tabIndex={-1} hidden={!open}>
        {languages.map((option) => (
          <li key={option}>
            <button
              type="button"
              lang={option}
              aria-pressed={language === option}
              onClick={() => {
                selectLanguage(option);
                closeAndFocus();
              }}
            >
              {languageNames[option]}
              {language === option && <span aria-hidden="true">✓</span>}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

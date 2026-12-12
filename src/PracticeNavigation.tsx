import { useEffect, useId, useRef, useState } from 'react';
import { NavLink } from 'react-router';
import { useLanguage } from './i18n/language';
import { navigateDropdown } from './navigateDropdown';

export default function PracticeNavigation({
  tools,
  active,
}: {
  tools: readonly { path: string; label: string }[];
  active: boolean;
}) {
  const { t } = useLanguage();
  const [openedBy, setOpenedBy] = useState<'hover' | 'activation' | null>(null);
  const disclosure = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const listId = useId();

  useEffect(() => {
    if (!openedBy) return;

    function dismissOutside(event: PointerEvent) {
      if (!disclosure.current?.contains(event.target as Node)) setOpenedBy(null);
    }

    function dismissOnEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (disclosure.current?.contains(document.activeElement)) trigger.current?.focus();
      setOpenedBy(null);
    }

    document.addEventListener('pointerdown', dismissOutside);
    document.addEventListener('keydown', dismissOnEscape);
    return () => {
      document.removeEventListener('pointerdown', dismissOutside);
      document.removeEventListener('keydown', dismissOnEscape);
    };
  }, [openedBy]);

  return (
    <div
      className="practice-navigation"
      ref={disclosure}
      onKeyDown={(event) => navigateDropdown(event, list.current)}
      onPointerEnter={(event) => {
        if (event.pointerType !== 'touch') setOpenedBy((current) => current ?? 'hover');
      }}
      onPointerLeave={() => {
        if (disclosure.current?.contains(document.activeElement)) return;
        setOpenedBy((current) => current === 'hover' ? null : current);
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpenedBy(null);
      }}
    >
      <button
        ref={trigger}
        type="button"
        data-active={active}
        aria-expanded={openedBy !== null}
        aria-controls={listId}
        onClick={() => setOpenedBy((current) => current === 'activation' ? null : 'activation')}
      >
        {t('Practice')}
        <span className="practice-nav-chevron" aria-hidden="true" />
      </button>
      <ul ref={list} id={listId} hidden={!openedBy}>
        {tools.map(({ path, label }) => (
          <li key={path}>
            <NavLink
              to={path}
              end
              onClick={(event) => {
                if (event.currentTarget.getAttribute('aria-current') !== 'page') return;
                trigger.current?.focus();
                setOpenedBy(null);
              }}
            >
              {t(label)}
            </NavLink>
          </li>
        ))}
      </ul>
    </div>
  );
}

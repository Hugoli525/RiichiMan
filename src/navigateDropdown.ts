import type { KeyboardEvent } from 'react';

export function navigateDropdown(event: KeyboardEvent, list: HTMLUListElement | null) {
  if (!list || list.hidden || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const { key } = event;
  if (key !== 'ArrowDown' && key !== 'ArrowUp' && key !== 'Home' && key !== 'End') return;

  const entries = Array.from(list.querySelectorAll<HTMLElement>('a[href], button:enabled'));
  const last = entries.length - 1;
  const current = entries.findIndex((entry) => entry === event.target);
  let next = current;
  switch (key) {
    case 'ArrowDown':
      next = Math.min(last, current + 1);
      break;
    case 'ArrowUp':
      next = current < 0 ? last : Math.max(0, current - 1);
      break;
    case 'Home':
      next = 0;
      break;
    case 'End':
      next = last;
      break;
  }

  event.preventDefault();
  entries[next]?.focus();
}

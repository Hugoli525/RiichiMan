import { useCallback, useLayoutEffect, useRef } from 'react';
import type { DropAnimationFunction } from '@dnd-kit/dom';

const landingDuration = 250;

export function useTileLanding() {
  const active = useRef(new Map<Element, () => void>());

  useLayoutEffect(() => {
    const landings = active.current;
    return () => landings.forEach((cancel) => cancel());
  }, []);

  const cancelLanding = useCallback((element: Element) => active.current.get(element)?.(), []);

  const animateLanding = useCallback<DropAnimationFunction>(({ element, feedbackElement, moved }) => {
    const face = element.querySelector(':scope > .tile-face');
    if (!moved || !element.isConnected || !face || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const start = feedbackElement.getBoundingClientRect();
    const preview = document.createElement('div');
    preview.className = element.className;
    preview.classList.remove('is-dragging');
    preview.classList.add('tile-landing-preview');
    preview.setAttribute('aria-hidden', 'true');
    preview.append(face.cloneNode(true));
    preview.style.width = `${start.width}px`;
    preview.style.height = `${start.height}px`;
    preview.style.transform = `translate(${start.x}px, ${start.y}px)`;

    cancelLanding(element);
    element.setAttribute('data-tile-landing', '');
    document.body.append(preview);

    const startTime = performance.now();
    let frame = requestAnimationFrame(advance);
    active.current.set(element, finish);

    function finish() {
      cancelAnimationFrame(frame);
      preview.remove();
      element.removeAttribute('data-tile-landing');
      active.current.delete(element);
    }

    function advance(now: number) {
      const progress = Math.max(0, (now - startTime) / landingDuration);
      if (!element.isConnected || progress >= 1) {
        finish();
        return;
      }

      // A second drop may move the destination before this tile arrives.
      const target = element.getBoundingClientRect();
      const remaining = (1 - progress) ** 3;
      const x = target.x + (start.x - target.x) * remaining;
      const y = target.y + (start.y - target.y) * remaining;
      preview.style.transform = `translate(${x}px, ${y}px)`;
      frame = requestAnimationFrame(advance);
    }
    // Feedback can release the drag as soon as this callback returns.
  }, [cancelLanding]);

  return { animateLanding, cancelLanding };
}

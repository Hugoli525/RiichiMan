import { fireEvent } from '@testing-library/react';

export function visit(pathname: string) {
  window.history.pushState(null, '', pathname);
  fireEvent.popState(window);
}

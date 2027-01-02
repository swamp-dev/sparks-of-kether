import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

// RTL's render attaches nodes to document.body; clean up between tests so
// selectors are isolated.
afterEach(() => {
  cleanup();
});

// jsdom does no layout and ships no `scrollIntoView`. Components call it
// to bring a newly opened region into view (#353); a test that cares
// replaces this no-op with a spy.
if (typeof Element.prototype.scrollIntoView !== 'function') {
  Element.prototype.scrollIntoView = (): void => {};
}

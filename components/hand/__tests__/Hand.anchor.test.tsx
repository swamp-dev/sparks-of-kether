import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { Hand } from '../Hand';

/**
 * #355 — what the floating fan is centred on. The viewport anchor
 * stretches the fixed box across the viewport; the parent anchor
 * leaves `left`/`right` at `auto` so the box keeps its static
 * position (centred by a flex parent). Where the fan lands on screen
 * is held by `e2e/shed-to-cap.spec.ts`.
 */
describe('Hand — anchor', () => {
  const classes = (container: HTMLElement): string[] =>
    (container.querySelector('[data-hand]')?.className ?? '').split(/\s+/);

  it('spans the viewport by default', () => {
    const { container } = render(<Hand hand={[0, 1, 2]} visible={true} />);
    expect(classes(container)).toEqual(expect.arrayContaining(['fixed', 'inset-x-0', 'bottom-0']));
  });

  it('anchor="parent" drops the left and right insets', () => {
    const { container } = render(<Hand hand={[0, 1, 2]} visible={true} anchor="parent" />);
    expect(classes(container)).toEqual(expect.arrayContaining(['fixed', 'bottom-0']));
    expect(classes(container)).not.toContain('inset-x-0');
  });

  it('the inline layout ignores the anchor', () => {
    const { container } = render(
      <Hand hand={[0, 1, 2]} visible={true} layout="inline" anchor="parent" />,
    );
    expect(classes(container)).not.toContain('fixed');
  });
});

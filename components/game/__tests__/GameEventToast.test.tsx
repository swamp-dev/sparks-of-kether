import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { GameEventToast } from '../GameEventToast';

function regionClass(): string {
  return screen.getByTestId('game-event-toast-region').getAttribute('class') ?? '';
}

describe('GameEventToast — position (#428)', () => {
  it('sits at the top of the viewport by default', () => {
    render(<GameEventToast event={null} />);
    expect(regionClass()).toMatch(/\btop-4\b/);
    expect(regionClass()).not.toMatch(/md:top-/);
  });

  it('drops below the action bar from md up with belowActionBar', () => {
    render(<GameEventToast event={null} belowActionBar />);
    // Mobile has no action bar at the top: the base offset stays.
    expect(regionClass()).toMatch(/\btop-4\b/);
    expect(regionClass()).toMatch(/md:top-\[6\.25rem\]/);
  });
});

import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { GameEventToast } from '../GameEventToast';

// Whole class tokens, never substrings: two classes fused by a lost
// space (`justify-centermd:top-[6.25rem]`) apply neither, and a
// substring match still passes.
function regionClasses(): string[] {
  return [...screen.getByTestId('game-event-toast-region').classList];
}

describe('GameEventToast — position (#428)', () => {
  it('sits centred at the top of the viewport by default', () => {
    render(<GameEventToast event={null} />);
    const classes = regionClasses();
    expect(classes).toContain('top-4');
    expect(classes).toContain('justify-center');
    expect(classes.filter((c) => c.startsWith('md:top-'))).toEqual([]);
  });

  it('drops below the action bar from md up with belowActionBar, still centred', () => {
    render(<GameEventToast event={null} belowActionBar />);
    const classes = regionClasses();
    // Mobile has no action bar at the top: the base offset stays.
    expect(classes).toContain('top-4');
    expect(classes).toContain('justify-center');
    expect(classes).toContain('md:top-[6.25rem]');
  });
});

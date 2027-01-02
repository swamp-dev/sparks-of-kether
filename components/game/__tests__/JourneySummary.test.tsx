import { afterEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { JourneySummary, LOW_CONTRAST_DOT_RING, playAgainHref } from '../JourneySummary';
import { makePlayer, makeState, statSheet } from '@/test/fixtures';
import type { FinalThresholdResult } from '@/engine/endgame';
import { LAST_GAME_KEY, writeLastGame } from '@/lib/last-game';

/**
 * Pinning the decorative additions for Issue E (#74):
 *
 *   - Each player's zodiac glyph (♈ … ♓) appears near their name.
 *   - A 10-glyph Sefirot strip (Hebrew letters with aria-hidden) is
 *     rendered in the success branch.
 *   - Each player's stat values appear in a breakdown section.
 *   - The rejected branch (outcome.ok = false) renders without errors.
 */

function makeWonOutcome(illumination = 20, separation = 5): FinalThresholdResult {
  const wonState = makeState({}, { illumination, separation });
  return {
    ok: true,
    value: {
      state: wonState,
      status: 'won',
    },
  };
}

function makeLostOutcome(illumination = 5, separation = 10): FinalThresholdResult {
  const lostState = makeState({}, { illumination, separation });
  return {
    ok: true,
    value: {
      state: lostState,
      status: 'lost',
      reason: 'illumination-gap',
    },
  };
}

const TWO_PLAYERS = [
  makePlayer({ id: 'p1', name: 'Alex', zodiacSign: 'aries', stats: statSheet({ harmony: 14 }) }),
  makePlayer({ id: 'p2', name: 'Bea', zodiacSign: 'scorpio', stats: statSheet({ strength: 16 }) }),
];

describe('JourneySummary — won branch', () => {
  it('shows the win headline', () => {
    const state = makeState({}, { players: TWO_PLAYERS });
    render(<JourneySummary state={state} outcome={makeWonOutcome()} reflections={{}} />);
    expect(screen.getByText(/The Tree is illuminated/i)).toBeTruthy();
  });

  it('renders the zodiac glyph for each player', () => {
    const state = makeState({}, { players: TWO_PLAYERS });
    render(<JourneySummary state={state} outcome={makeWonOutcome()} reflections={{}} />);
    // Aries = ♈, Scorpio = ♏
    expect(screen.getAllByText('♈').length).toBeGreaterThan(0);
    expect(screen.getAllByText('♏').length).toBeGreaterThan(0);
  });

  it('renders the Sefirot decoration strip (10 Hebrew glyphs)', () => {
    const state = makeState({}, { players: TWO_PLAYERS });
    render(<JourneySummary state={state} outcome={makeWonOutcome()} reflections={{}} />);
    const strip = document.querySelector('[data-sefirot-strip]');
    expect(strip).not.toBeNull();
    if (!strip) throw new Error('sefirot strip not found');
    const glyphs = strip.querySelectorAll('[data-sefirah-glyph]');
    expect(glyphs.length).toBe(10);
  });

  it('renders stat values for each player', () => {
    const state = makeState({}, { players: TWO_PLAYERS });
    render(<JourneySummary state={state} outcome={makeWonOutcome()} reflections={{}} />);
    // harmony=14 for p1 (default stats have harmony=10, we override to 14)
    expect(screen.getAllByText('14').length).toBeGreaterThan(0);
    // strength=16 for p2
    expect(screen.getAllByText('16').length).toBeGreaterThan(0);
  });

  it('renders a colored dot for each Sefirah per player in the stat table', () => {
    const state = makeState({}, { players: TWO_PLAYERS });
    render(<JourneySummary state={state} outcome={makeWonOutcome()} reflections={{}} />);
    const dots = document.querySelectorAll('[data-sefirah-dot]');
    // 10 sefirot × 2 players
    expect(dots.length).toBe(10 * state.players.length);
  });

  it('renders illumination and separation totals', () => {
    const state = makeState({}, { players: TWO_PLAYERS });
    render(<JourneySummary state={state} outcome={makeWonOutcome(20, 5)} reflections={{}} />);
    expect(screen.getByTestId('final-illumination').textContent).toBe('20');
    expect(screen.getByTestId('final-separation').textContent).toBe('5');
  });
});

describe('JourneySummary — lost branch', () => {
  it('shows the loss headline', () => {
    const state = makeState({}, { players: TWO_PLAYERS });
    render(<JourneySummary state={state} outcome={makeLostOutcome()} reflections={{}} />);
    expect(screen.getByText(/the light fell short/i)).toBeTruthy();
  });
});

describe('JourneySummary — rejected branch', () => {
  it('renders the rejected headline without errors', () => {
    const state = makeState();
    const outcome: FinalThresholdResult = { ok: false, reason: 'not-all-at-kether' };
    render(<JourneySummary state={state} outcome={outcome} reflections={{}} />);
    expect(screen.getByText(/Not yet ready/i)).toBeTruthy();
  });
});

/**
 * #427: the summary was a dead end (no control at all), printed a
 * "(silent)" row per player in hot-seat where nobody can write a
 * reflection, and drew the Understanding dot near-black on the dark
 * panel.
 */

/** WCAG 2.x relative luminance of a `#rrggbb` colour. */
function luminance(hex: string): number {
  const channel = (i: number): number => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

// The panel is transparent over the app background: `ground` on
// cards and panels, `void` on the body (tailwind.config.ts).
const PANEL_TONES = ['#0e0a1f', '#0b0a1f'];

describe('JourneySummary — controls (#427)', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/');
    window.localStorage.clear();
  });

  it('shows a "Play again" link that starts a new hot-seat game', () => {
    window.history.replaceState(null, '', '/play?seed=7');
    const state = makeState({}, { players: TWO_PLAYERS });
    render(<JourneySummary state={state} outcome={makeWonOutcome()} reflections={{}} />);
    const link = screen.getByRole('link', { name: 'Play again' });
    // A bare /play: the hard navigation resets the setup state and
    // dropping ?seed deals a fresh game.
    expect(link.getAttribute('href')).toBe('/play');
  });

  it('shows a "Home" link to /', () => {
    const state = makeState({}, { players: TWO_PLAYERS });
    render(<JourneySummary state={state} outcome={makeWonOutcome()} reflections={{}} />);
    expect(screen.getByRole('link', { name: 'Home' }).getAttribute('href')).toBe('/');
  });

  it('offers no "Play again" in a room, only "Home"', () => {
    // Nothing moves a won room out of 'playing', and the lobby sends a
    // 'playing' room straight back to the play page: a lobby link
    // would loop into the game just won. The room reset is the
    // lobby's own flow, so a room gets "Home" alone.
    window.history.replaceState(null, '', '/rooms/ABCD/play');
    const state = makeState({}, { players: TWO_PLAYERS });
    render(<JourneySummary state={state} outcome={makeWonOutcome()} reflections={{}} />);
    expect(screen.queryByRole('link', { name: 'Play again' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Home' }).getAttribute('href')).toBe('/');
  });

  it('"Home" in a room forgets the finished game, as Leave does', () => {
    window.history.replaceState(null, '', '/rooms/ABCD/play');
    writeLastGame({ code: 'ABCD', nickname: 'Alex', roomState: 'playing', writtenAt: 1 });
    const state = makeState({}, { players: TWO_PLAYERS });
    render(<JourneySummary state={state} outcome={makeWonOutcome()} reflections={{}} />);
    const home = screen.getByRole('link', { name: 'Home' });
    // jsdom does not navigate; stop the click at the link itself.
    home.addEventListener('click', (event) => event.preventDefault());
    fireEvent.click(home);
    expect(window.localStorage.getItem(LAST_GAME_KEY)).toBeNull();
  });

  it('"Home" in hot-seat leaves a stored room game alone', () => {
    window.history.replaceState(null, '', '/play');
    writeLastGame({ code: 'ABCD', nickname: 'Alex', roomState: 'paused', writtenAt: 1 });
    const state = makeState({}, { players: TWO_PLAYERS });
    render(<JourneySummary state={state} outcome={makeWonOutcome()} reflections={{}} />);
    const home = screen.getByRole('link', { name: 'Home' });
    home.addEventListener('click', (event) => event.preventDefault());
    fireEvent.click(home);
    expect(window.localStorage.getItem(LAST_GAME_KEY)).not.toBeNull();
  });

  it('shows both controls on the lost and rejected branches', () => {
    const state = makeState({}, { players: TWO_PLAYERS });
    const { unmount } = render(
      <JourneySummary state={state} outcome={makeLostOutcome()} reflections={{}} />,
    );
    expect(screen.getByRole('link', { name: 'Play again' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Home' })).toBeTruthy();
    unmount();
    render(
      <JourneySummary
        state={state}
        outcome={{ ok: false, reason: 'not-all-at-kether' }}
        reflections={{}}
      />,
    );
    expect(screen.getByRole('link', { name: 'Play again' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Home' })).toBeTruthy();
  });
});

describe('playAgainHref (#427)', () => {
  it.each([
    ['/play', '/play'],
    ['/', '/play'],
    ['/rooms/ABCD/play', null],
    ['/rooms/ABCD/play/', null],
    ['/rooms/ABCD', null],
    ['/rooms', '/play'],
    ['/rooms/', '/play'],
  ])('%s → %s', (pathname, expected) => {
    expect(playAgainHref(pathname)).toBe(expected);
  });
});

describe('JourneySummary — reflections (#427)', () => {
  it('shows no Reflections section and no "(silent)" row when nobody wrote one', () => {
    const state = makeState({}, { players: TWO_PLAYERS });
    render(<JourneySummary state={state} outcome={makeWonOutcome()} reflections={{ p1: '   ' }} />);
    expect(screen.queryByText('(silent)')).toBeNull();
    expect(screen.queryByText('Reflections')).toBeNull();
    expect(document.querySelectorAll('[data-reflection-of]').length).toBe(0);
  });

  it('shows a row only for the players who wrote a reflection', () => {
    const state = makeState({}, { players: TWO_PLAYERS });
    render(
      <JourneySummary
        state={state}
        outcome={makeWonOutcome()}
        reflections={{ p2: ' We carried each other. ' }}
      />,
    );
    expect(screen.getByText('Reflections')).toBeTruthy();
    expect(screen.getByText('"We carried each other."')).toBeTruthy();
    expect(document.querySelector('[data-reflection-of="p2"]')).not.toBeNull();
    expect(document.querySelector('[data-reflection-of="p1"]')).toBeNull();
    expect(screen.queryByText('(silent)')).toBeNull();
  });
});

describe('JourneySummary — Understanding dot (#427)', () => {
  it('Understanding dot meets 3:1 contrast against the summary panel', () => {
    const state = makeState({}, { players: TWO_PLAYERS });
    render(<JourneySummary state={state} outcome={makeWonOutcome()} reflections={{}} />);
    for (const tone of PANEL_TONES) {
      expect(contrastRatio(LOW_CONTRAST_DOT_RING, tone)).toBeGreaterThanOrEqual(3);
    }
    const dots = document.querySelectorAll<HTMLElement>('[data-sefirah-dot="binah"]');
    expect(dots.length).toBe(state.players.length);
    for (const dot of dots) {
      // The ring is what reads, so it must be drawn at full strength:
      // an opacity below 1 would thin the measured contrast.
      expect(dot.style.boxShadow).toContain(LOW_CONTRAST_DOT_RING);
      expect(dot.style.opacity).toBe('1');
      // The dot keeps Binah's own colour (reference/sefirot.md).
      expect(dot.style.background).toBe('rgb(26, 26, 26)');
    }
  });

  it('leaves the other nine dots without a ring', () => {
    const state = makeState({}, { players: TWO_PLAYERS });
    render(<JourneySummary state={state} outcome={makeWonOutcome()} reflections={{}} />);
    const ringed = [...document.querySelectorAll<HTMLElement>('[data-sefirah-dot]')].filter(
      (dot) => dot.style.boxShadow !== '',
    );
    expect(ringed.length).toBe(state.players.length);
  });
});

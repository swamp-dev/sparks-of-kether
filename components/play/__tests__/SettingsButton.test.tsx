import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import type { AxeResults } from 'axe-core';
import { SettingsButton } from '../SettingsButton';
import {
  SoundSettingsProvider,
  SFX_ENABLED_STORAGE_KEY,
  MUSIC_ENABLED_STORAGE_KEY,
} from '@/lib/sound/settings';
import { CARD_SKIN_STORAGE_KEY, CardSkinSettingsProvider } from '@/lib/settings/card-skin';
import { PANTHEON_STORAGE_KEY, PantheonSettingsProvider } from '@/lib/settings/pantheon';
import { TEST_CARD_SKIN } from '@/lib/settings/__tests__/test-card-skin';
import { DEFAULT_CARD_SKIN_ID, cardSkinById, type CardSkin } from '@/data/skins/cards';

function expectNoViolations(results: AxeResults): void {
  if (results.violations.length === 0) return;
  const summary = results.violations
    .map((v) => `  - [${v.id}] ${v.help} (${v.nodes.length} nodes)`)
    .join('\n');
  throw new Error(`axe found ${results.violations.length} violation(s):\n${summary}`);
}

/**
 * Settings button + popover (#321, #76, #77).
 *
 * - Floating cog button bottom-right of game pages.
 * - Opens a popover with two toggles: Sound effects (SFX) + Music.
 * - SFX defaults ON; Music defaults OFF.
 * - Reduced-motion is read-only (system-driven).
 * - Esc closes the popover.
 * - Focus trap: Tab cycles within the popover.
 * - Axe-clean.
 */

function renderWithProvider(): ReturnType<typeof render> {
  return render(
    <SoundSettingsProvider>
      <SettingsButton />
    </SoundSettingsProvider>,
  );
}

const setReducedMotion = (reduce: boolean): void => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('prefers-reduced-motion: reduce') ? reduce : false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: () => false,
  }));
};

describe('SettingsButton', () => {
  beforeEach(() => {
    localStorage.clear();
    setReducedMotion(false);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders a labeled cog button by default', () => {
    renderWithProvider();
    const button = screen.getByRole('button', { name: /settings/i });
    expect(button).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('opens the popover when the cog is clicked', async () => {
    const user = userEvent.setup();
    renderWithProvider();
    await user.click(screen.getByRole('button', { name: /settings/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('SFX toggle defaults ON and persists to localStorage', async () => {
    const user = userEvent.setup();
    renderWithProvider();
    await user.click(screen.getByRole('button', { name: /settings/i }));
    const dialog = screen.getByRole('dialog');
    const sfxSwitch = within(dialog).getByRole('switch', { name: /sound effects/i });
    expect(sfxSwitch).toHaveAttribute('aria-checked', 'true');

    await user.click(sfxSwitch);
    expect(sfxSwitch).toHaveAttribute('aria-checked', 'false');
    expect(localStorage.getItem(SFX_ENABLED_STORAGE_KEY)).toBe('false');
  });

  it('Music toggle defaults OFF and persists to localStorage', async () => {
    const user = userEvent.setup();
    renderWithProvider();
    await user.click(screen.getByRole('button', { name: /settings/i }));
    const dialog = screen.getByRole('dialog');
    const musicSwitch = within(dialog).getByRole('switch', { name: /music/i });
    expect(musicSwitch).toHaveAttribute('aria-checked', 'false');

    await user.click(musicSwitch);
    expect(musicSwitch).toHaveAttribute('aria-checked', 'true');
    expect(localStorage.getItem(MUSIC_ENABLED_STORAGE_KEY)).toBe('true');
  });

  it('shows reduced-motion as a read-only system-driven status', async () => {
    setReducedMotion(true);
    const user = userEvent.setup();
    renderWithProvider();
    await user.click(screen.getByRole('button', { name: /settings/i }));
    const dialog = screen.getByRole('dialog');
    const status = within(dialog).getByTestId('reduced-motion-status');
    expect(status).toHaveTextContent(/on|reduce/i);
  });

  it('closes the popover when Escape is pressed', async () => {
    const user = userEvent.setup();
    renderWithProvider();
    await user.click(screen.getByRole('button', { name: /settings/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('closes the popover when the close button is clicked', async () => {
    const user = userEvent.setup();
    renderWithProvider();
    await user.click(screen.getByRole('button', { name: /settings/i }));
    const dialog = screen.getByRole('dialog');
    const close = within(dialog).getByRole('button', { name: /close/i });
    await user.click(close);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('returns focus to the trigger when the popover closes', async () => {
    const user = userEvent.setup();
    renderWithProvider();
    const trigger = screen.getByRole('button', { name: /settings/i });
    await user.click(trigger);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.activeElement).toBe(trigger);
  });

  it('is axe-clean when closed and when open', async () => {
    const user = userEvent.setup();
    const { container } = renderWithProvider();
    expectNoViolations(await axe(container));
    await user.click(screen.getByRole('button', { name: /settings/i }));
    expectNoViolations(await axe(container));
  });
});

/**
 * The "Card art" radio group (#423). Built from the skins the card skin
 * provider lists, so these tests inject a second skin beside the default.
 */
describe('SettingsButton — Card art radio group (#423)', () => {
  const defaultSkin = cardSkinById(DEFAULT_CARD_SKIN_ID);
  const TWO_SKINS: readonly CardSkin[] = [defaultSkin, TEST_CARD_SKIN];

  function renderWithSkins(skins: readonly CardSkin[]): ReturnType<typeof render> {
    return render(
      <SoundSettingsProvider>
        <CardSkinSettingsProvider skins={skins}>
          <SettingsButton />
        </CardSkinSettingsProvider>
      </SoundSettingsProvider>,
    );
  }

  async function openCardArtGroup(user: ReturnType<typeof userEvent.setup>): Promise<HTMLElement> {
    await user.click(screen.getByRole('button', { name: /settings/i }));
    return within(screen.getByRole('dialog')).getByRole('radiogroup', { name: 'Card art' });
  }

  function radios(group: HTMLElement): { first: HTMLElement; second: HTMLElement } {
    return {
      first: within(group).getByRole('radio', { name: defaultSkin.name }),
      second: within(group).getByRole('radio', { name: TEST_CARD_SKIN.name }),
    };
  }

  beforeEach(() => {
    localStorage.clear();
    setReducedMotion(false);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the Card art group only when more than one skin is registered', async () => {
    const user = userEvent.setup();
    const one = renderWithSkins([defaultSkin]);
    await user.click(screen.getByRole('button', { name: /settings/i }));
    expect(screen.getByRole('radiogroup', { name: 'Pantheon' })).toBeInTheDocument();
    expect(screen.queryByRole('radiogroup', { name: 'Card art' })).not.toBeInTheDocument();
    expect(screen.queryByText('Card art')).not.toBeInTheDocument();
    one.unmount();

    renderWithSkins(TWO_SKINS);
    const group = await openCardArtGroup(user);
    expect(within(group).getAllByRole('radio')).toHaveLength(2);
  });

  it('hides the Card art group without a card skin provider', async () => {
    const user = userEvent.setup();
    renderWithProvider();
    await user.click(screen.getByRole('button', { name: /settings/i }));
    expect(screen.queryByRole('radiogroup', { name: 'Card art' })).not.toBeInTheDocument();
  });

  it('lists each skin by name, with the default selected', async () => {
    const user = userEvent.setup();
    renderWithSkins(TWO_SKINS);
    const { first, second } = radios(await openCardArtGroup(user));
    expect(first).toHaveAttribute('aria-checked', 'true');
    expect(second).toHaveAttribute('aria-checked', 'false');
  });

  it('selects the stored skin', async () => {
    localStorage.setItem(CARD_SKIN_STORAGE_KEY, TEST_CARD_SKIN.id);
    const user = userEvent.setup();
    renderWithSkins(TWO_SKINS);
    const { first, second } = radios(await openCardArtGroup(user));
    expect(first).toHaveAttribute('aria-checked', 'false');
    expect(second).toHaveAttribute('aria-checked', 'true');
  });

  it('clicking a skin selects it and persists the choice', async () => {
    const user = userEvent.setup();
    renderWithSkins(TWO_SKINS);
    const { first, second } = radios(await openCardArtGroup(user));
    await user.click(second);
    expect(second).toHaveAttribute('aria-checked', 'true');
    expect(first).toHaveAttribute('aria-checked', 'false');
    expect(localStorage.getItem(CARD_SKIN_STORAGE_KEY)).toBe(TEST_CARD_SKIN.id);
  });

  it('arrow keys move the choice and the focus, and wrap', async () => {
    const user = userEvent.setup();
    renderWithSkins(TWO_SKINS);
    const { first, second } = radios(await openCardArtGroup(user));
    first.focus();
    await user.keyboard('{ArrowDown}');
    expect(second).toHaveAttribute('aria-checked', 'true');
    expect(document.activeElement).toBe(second);
    await user.keyboard('{ArrowRight}');
    expect(first).toHaveAttribute('aria-checked', 'true');
    expect(document.activeElement).toBe(first);
    await user.keyboard('{ArrowUp}');
    expect(second).toHaveAttribute('aria-checked', 'true');
    await user.keyboard('{ArrowLeft}');
    expect(first).toHaveAttribute('aria-checked', 'true');
    expect(localStorage.getItem(CARD_SKIN_STORAGE_KEY)).toBe(DEFAULT_CARD_SKIN_ID);
  });

  it('arrow keys in the Card art group leave the pantheon alone', async () => {
    const user = userEvent.setup();
    // A real pantheon provider: with the no-op stub this could not fail.
    render(
      <SoundSettingsProvider>
        <PantheonSettingsProvider>
          <CardSkinSettingsProvider skins={TWO_SKINS}>
            <SettingsButton />
          </CardSkinSettingsProvider>
        </PantheonSettingsProvider>
      </SoundSettingsProvider>,
    );
    const { first, second } = radios(await openCardArtGroup(user));
    const pantheon = screen.getByRole('radiogroup', { name: 'Pantheon' });
    const checkedBefore = within(pantheon).getByRole('radio', { checked: true });
    first.focus();
    await user.keyboard('{ArrowDown}');
    expect(second).toHaveAttribute('aria-checked', 'true');
    expect(within(pantheon).getByRole('radio', { checked: true })).toBe(checkedBefore);
    expect(localStorage.getItem(PANTHEON_STORAGE_KEY)).toBeNull();
  });

  it('only the selected skin is a tab stop', async () => {
    const user = userEvent.setup();
    renderWithSkins(TWO_SKINS);
    const { first, second } = radios(await openCardArtGroup(user));
    expect(first).toHaveAttribute('tabindex', '0');
    expect(second).toHaveAttribute('tabindex', '-1');
  });

  it('an unknown stored id leaves the default skin selected and reachable by Tab', async () => {
    localStorage.setItem(CARD_SKIN_STORAGE_KEY, '__test_unknown_card_skin__');
    const user = userEvent.setup();
    renderWithSkins(TWO_SKINS);
    const { first, second } = radios(await openCardArtGroup(user));
    expect(first).toHaveAttribute('aria-checked', 'true');
    expect(first).toHaveAttribute('tabindex', '0');
    expect(second).toHaveAttribute('tabindex', '-1');
  });

  it('is axe-clean with the Card art group shown', async () => {
    const user = userEvent.setup();
    const { container } = renderWithSkins(TWO_SKINS);
    await openCardArtGroup(user);
    expectNoViolations(await axe(container));
  });
});

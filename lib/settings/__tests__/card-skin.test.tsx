import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { renderToString } from 'react-dom/server';

import { CARD_SKINS, DEFAULT_CARD_SKIN_ID, cardSkinById } from '@/data/skins/cards';
import { CARD_SKIN_STORAGE_KEY, CardSkinSettingsProvider, useCardSkin } from '../card-skin';
import { TEST_CARD_SKIN } from './test-card-skin';

/**
 * The card skin settings store (#423):
 *
 *   - The first render uses the default skin, on the server and in the
 *     browser, whatever storage holds. Storage is read after mount.
 *   - The setter writes the id to `localStorage`; the next mount reads it.
 *   - An id the registry does not know stays in storage and resolves to
 *     the default skin.
 *   - Without a provider the hook returns the default skin and a setter
 *     that does nothing.
 */

const defaultSkin = cardSkinById(DEFAULT_CARD_SKIN_ID);
const TWO_SKINS = [defaultSkin, TEST_CARD_SKIN] as const;

const wrapper = ({ children }: { children: React.ReactNode }): React.JSX.Element => (
  <CardSkinSettingsProvider skins={TWO_SKINS}>{children}</CardSkinSettingsProvider>
);

/** Mount the hook and record the skin id of every render, first to last. */
function renderRecorded(): {
  readonly rendered: string[];
  readonly result: { current: ReturnType<typeof useCardSkin> };
} {
  const rendered: string[] = [];
  const { result } = renderHook(
    () => {
      const value = useCardSkin();
      rendered.push(value.cardSkin.id);
      return value;
    },
    { wrapper },
  );
  return { rendered, result };
}

function ActiveSkinName(): React.JSX.Element {
  return <p>{useCardSkin().cardSkin.name}</p>;
}

describe('useCardSkin', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('uses the default skin when nothing is stored', () => {
    const { result } = renderHook(() => useCardSkin(), { wrapper });
    expect(result.current.cardSkinId).toBe(DEFAULT_CARD_SKIN_ID);
    expect(result.current.cardSkin).toBe(defaultSkin);
    expect(result.current.cardSkins).toBe(TWO_SKINS);
  });

  it('lists the registry when no skins are injected', () => {
    const { result } = renderHook(() => useCardSkin(), {
      wrapper: ({ children }) => <CardSkinSettingsProvider>{children}</CardSkinSettingsProvider>,
    });
    expect(result.current.cardSkins).toBe(CARD_SKINS);
  });

  it('renders the default skin first, then the stored one', () => {
    localStorage.setItem(CARD_SKIN_STORAGE_KEY, TEST_CARD_SKIN.id);
    const { rendered, result } = renderRecorded();
    expect(rendered[0]).toBe(DEFAULT_CARD_SKIN_ID);
    expect(result.current.cardSkin).toBe(TEST_CARD_SKIN);
  });

  it('renders the default skin on the server, whatever storage holds', () => {
    localStorage.setItem(CARD_SKIN_STORAGE_KEY, TEST_CARD_SKIN.id);
    const html = renderToString(
      <CardSkinSettingsProvider skins={TWO_SKINS}>
        <ActiveSkinName />
      </CardSkinSettingsProvider>,
    );
    expect(html).toContain(defaultSkin.name);
    expect(html).not.toContain(TEST_CARD_SKIN.name);
  });

  it('persists the chosen skin id and restores it on mount', () => {
    const first = renderHook(() => useCardSkin(), { wrapper });
    act(() => {
      first.result.current.setCardSkinId(TEST_CARD_SKIN.id);
    });
    expect(first.result.current.cardSkinId).toBe(TEST_CARD_SKIN.id);
    expect(first.result.current.cardSkin).toBe(TEST_CARD_SKIN);
    expect(localStorage.getItem(CARD_SKIN_STORAGE_KEY)).toBe(TEST_CARD_SKIN.id);
    first.unmount();

    const { rendered, result } = renderRecorded();
    expect(rendered[0]).toBe(DEFAULT_CARD_SKIN_ID);
    expect(result.current.cardSkinId).toBe(TEST_CARD_SKIN.id);
    expect(result.current.cardSkin).toBe(TEST_CARD_SKIN);
  });

  it('resolves an unknown stored id to the default skin', () => {
    const UNKNOWN_ID = '__test_unknown_card_skin__';
    localStorage.setItem(CARD_SKIN_STORAGE_KEY, UNKNOWN_ID);
    const { result } = renderHook(() => useCardSkin(), { wrapper });
    expect(result.current.cardSkinId).toBe(UNKNOWN_ID);
    expect(result.current.cardSkin).toBe(defaultSkin);
    // Not overwritten: the id survives for a build that knows the skin.
    expect(localStorage.getItem(CARD_SKIN_STORAGE_KEY)).toBe(UNKNOWN_ID);
  });

  it('ignores an empty stored id', () => {
    localStorage.setItem(CARD_SKIN_STORAGE_KEY, '');
    const { result } = renderHook(() => useCardSkin(), { wrapper });
    expect(result.current.cardSkinId).toBe(DEFAULT_CARD_SKIN_ID);
  });

  it('returns the default skin and a no-op setter without a provider', () => {
    const { result } = renderHook(() => useCardSkin());
    expect(result.current.cardSkinId).toBe(DEFAULT_CARD_SKIN_ID);
    expect(result.current.cardSkin).toBe(defaultSkin);
    expect(result.current.cardSkins).toBe(CARD_SKINS);
    act(() => {
      result.current.setCardSkinId(TEST_CARD_SKIN.id);
    });
    expect(result.current.cardSkinId).toBe(DEFAULT_CARD_SKIN_ID);
    expect(localStorage.getItem(CARD_SKIN_STORAGE_KEY)).toBeNull();
  });

  it('keeps the default skin when reading storage throws', () => {
    const original = Storage.prototype.getItem;
    Storage.prototype.getItem = () => {
      throw new Error('storage disabled');
    };
    try {
      const { result } = renderHook(() => useCardSkin(), { wrapper });
      expect(result.current.cardSkin).toBe(defaultSkin);
    } finally {
      Storage.prototype.getItem = original;
    }
  });

  it('applies the choice for the session when writing storage throws', () => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = () => {
      throw new Error('quota exceeded');
    };
    try {
      const { result } = renderHook(() => useCardSkin(), { wrapper });
      expect(() => {
        act(() => {
          result.current.setCardSkinId(TEST_CARD_SKIN.id);
        });
      }).not.toThrow();
      expect(result.current.cardSkin).toBe(TEST_CARD_SKIN);
    } finally {
      Storage.prototype.setItem = original;
    }
  });
});

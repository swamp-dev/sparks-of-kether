'use client';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import {
  CARD_SKINS,
  DEFAULT_CARD_SKIN_ID,
  cardSkinById,
  type CardSkin,
} from '@/data/skins/cards';

/**
 * Card skin settings store (#423). One slot: `cardSkinId`, per player,
 * kept in `localStorage`. Card art is cosmetic, so two players in one
 * room may see different decks and no game state is involved.
 *
 * Modelled on `lib/settings/pantheon.tsx`, with one difference: storage
 * is read in an effect after mount, never in `useState`'s initializer.
 * The server renders the default skin's `<image href>`, and React does
 * not patch a mismatched attribute during hydration, so a first client
 * render in another skin would leave the default art in place. A player
 * with another skin sees the default art for the first paint, then their
 * own (`docs/plans/tarot-skins.md` § Selection and persistence).
 *
 * The stored id is kept as it is even when the registry does not know
 * it; `cardSkin` then resolves to the default skin.
 */

export const CARD_SKIN_STORAGE_KEY = 'sok.cardSkinId';

interface CardSkinSettingsContextValue {
  /** The stored id, possibly one the registry does not know. */
  readonly cardSkinId: string;
  /** The skin to draw: the default skin for an unknown id. */
  readonly cardSkin: CardSkin;
  /** The skins the player can choose from. */
  readonly cardSkins: readonly CardSkin[];
  readonly setCardSkinId: (next: string) => void;
}

const CardSkinSettingsContext = createContext<CardSkinSettingsContextValue | null>(null);

interface CardSkinSettingsProviderProps {
  readonly children: ReactNode;
  /** The skins to choose from. Defaults to the registry; tests inject their own. */
  readonly skins?: readonly CardSkin[];
}

/** The stored id, or null when there is none or storage cannot be read. */
function readStoredId(): string | null {
  try {
    const stored = window.localStorage.getItem(CARD_SKIN_STORAGE_KEY);
    return stored !== null && stored.length > 0 ? stored : null;
  } catch {
    // Storage can throw in private browsing or when it is disabled.
    return null;
  }
}

export function CardSkinSettingsProvider({
  children,
  skins = CARD_SKINS,
}: CardSkinSettingsProviderProps): JSX.Element {
  const [cardSkinId, setCardSkinIdState] = useState<string>(DEFAULT_CARD_SKIN_ID);

  useEffect(() => {
    const stored = readStoredId();
    if (stored !== null) setCardSkinIdState(stored);
  }, []);

  const setCardSkinId = useCallback((next: string) => {
    setCardSkinIdState(next);
    try {
      window.localStorage.setItem(CARD_SKIN_STORAGE_KEY, next);
    } catch {
      // The write can throw on quota or in private browsing. The choice
      // still holds for this session.
    }
  }, []);

  const value = useMemo(
    (): CardSkinSettingsContextValue => ({
      cardSkinId,
      cardSkin:
        skins.find((skin) => skin.id === cardSkinId) ?? cardSkinById(DEFAULT_CARD_SKIN_ID),
      cardSkins: skins,
      setCardSkinId,
    }),
    [cardSkinId, skins, setCardSkinId],
  );

  return (
    <CardSkinSettingsContext.Provider value={value}>{children}</CardSkinSettingsContext.Provider>
  );
}

const DEFAULT_STUB_VALUE: CardSkinSettingsContextValue = {
  cardSkinId: DEFAULT_CARD_SKIN_ID,
  cardSkin: cardSkinById(DEFAULT_CARD_SKIN_ID),
  cardSkins: CARD_SKINS,
  setCardSkinId: () => undefined,
};

/**
 * The active card skin and its setter. Without a
 * `<CardSkinSettingsProvider />` up-tree it returns the default skin and
 * a setter that does nothing, so a component that draws cards renders in
 * a unit test without a wrapper. In the app the provider is mounted in
 * `app/layout.tsx`.
 */
export function useCardSkin(): CardSkinSettingsContextValue {
  return useContext(CardSkinSettingsContext) ?? DEFAULT_STUB_VALUE;
}

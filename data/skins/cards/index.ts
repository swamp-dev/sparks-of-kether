/**
 * Card skin registry (#422). Ships to the browser: the card component
 * imports it, so nothing here may import a `node:` module. The validator
 * that reads the filesystem lives in `./validate.ts`.
 *
 * Adding a skin: write `data/skins/cards/<id>.ts` and list it in
 * `CARD_SKINS`. The unit test validates every entry.
 */

import type { CardSkin, CardSkinArt } from '../types';
import { waiteSmith } from './waite-smith';

export type { CardSkin, CardSkinArt } from '../types';

export const DEFAULT_CARD_SKIN_ID = 'waite-smith';

export const CARD_SKINS: readonly CardSkin[] = [waiteSmith];

/** The skin with this id; an unknown id resolves to the default skin. */
export function cardSkinById(id: string): CardSkin {
  return CARD_SKINS.find((skin) => skin.id === id) ?? waiteSmith;
}

/** What the card component needs to draw one card's art. */
export interface CardArt extends CardSkinArt {
  readonly url: string;
}

/**
 * The URL and art settings for a card. When the skin has no entry for the
 * card, the file and every art setting come from the default skin: the
 * default art under another deck's crop would be cut in the wrong place.
 */
export function cardArtFor(skin: CardSkin, arcanumNumber: number): CardArt {
  const source = skin.cards[arcanumNumber] === undefined ? waiteSmith : skin;
  const file = source.cards[arcanumNumber];
  if (file === undefined) {
    throw new Error(`No card art for arcanum ${arcanumNumber}`);
  }
  return {
    url: `${source.basePath}/${file}`,
    ...source.art,
    cropTop: source.cardArt?.[arcanumNumber]?.cropTop ?? source.art.cropTop,
  };
}

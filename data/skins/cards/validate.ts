/**
 * Node-only: reads the filesystem. Import it from tests and scripts, never
 * from the registry (`./index.ts`) or a component — those ship to the
 * browser.
 */
import { existsSync } from 'node:fs';
import path from 'node:path';

import type { CardSkin } from '../types';
import { validateSkinEnvelope } from '../validate';

const isArcanumNumber = (key: string): boolean => {
  const n = Number(key);
  return Number.isInteger(n) && n >= 0 && n <= 21;
};

/**
 * Validates a card skin: the shared envelope check, then the card rules.
 * Returns a list of problems; empty when the skin is valid.
 *
 * `assetRoot` is the folder `basePath` resolves under. It defaults to the
 * repo's `public/`; tests pass a fixture folder.
 */
export function validateCardSkin(
  skin: CardSkin,
  assetRoot: string = path.join(process.cwd(), 'public'),
): string[] {
  const cards = Object.entries(skin.cards);
  const problems = validateSkinEnvelope(skin, cards.length > 0);

  for (const [key, file] of cards) {
    if (!isArcanumNumber(key)) {
      problems.push(`cards: ${key} is not an arcanum number 0..21`);
    } else if (file === undefined || !existsSync(path.join(assetRoot, skin.basePath, file))) {
      problems.push(`cards: file ${skin.basePath}/${file} for card ${key} does not exist`);
    }
  }

  for (const key of Object.keys(skin.cardArt ?? {})) {
    if (!isArcanumNumber(key)) {
      problems.push(`cardArt: ${key} is not an arcanum number 0..21`);
    }
  }

  return problems;
}

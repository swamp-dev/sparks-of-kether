/**
 * Node-only: reads the filesystem. Import it from tests and scripts, never
 * from the registry (`./index.ts`) or a component — those ship to the
 * browser.
 */
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';

import { checkSkinSvg } from '@/lib/skins/svg-check';

import type { CardSkin } from '../types';
import { validateSkinEnvelope } from '../validate';

const isArcanumNumber = (key: string): boolean => {
  const n = Number(key);
  return Number.isInteger(n) && n >= 0 && n <= 21;
};

const isFile = (file: string): boolean =>
  statSync(file, { throwIfNoEntry: false })?.isFile() ?? false;

/**
 * Validates a card skin: the shared envelope check, then the card rules,
 * then the SVG safety check (`checkSkinSvg`, #425) on each SVG file.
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

  // `basePath` is a URL path as well as a folder under the asset root: a
  // relative one would resolve against the page's route.
  if (!skin.basePath.startsWith('/') || skin.basePath.endsWith('/')) {
    problems.push(
      `basePath ${JSON.stringify(skin.basePath)} must start with '/' and not end with one`,
    );
  }

  for (const [key, file] of cards) {
    if (!isArcanumNumber(key)) {
      problems.push(`cards: ${key} is not an arcanum number 0..21`);
      continue;
    }
    const filePath = file ? path.join(assetRoot, skin.basePath, file) : '';
    if (!isFile(filePath)) {
      problems.push(`cards: file ${skin.basePath}/${file} for card ${key} does not exist`);
      continue;
    }
    // An SVG file is checked by its extension as well as by the skin's
    // format: the browser reads a `.svg` as SVG whatever the manifest says.
    if (skin.format === 'svg' || /\.svg$/i.test(filePath)) {
      for (const problem of checkSkinSvg(readFileSync(filePath, 'utf8'))) {
        problems.push(`cards: file ${skin.basePath}/${file} for card ${key}: ${problem}`);
      }
    }
  }

  for (const key of Object.keys(skin.cardArt ?? {})) {
    if (!isArcanumNumber(key)) {
      problems.push(`cardArt: ${key} is not an arcanum number 0..21`);
    }
  }

  return problems;
}

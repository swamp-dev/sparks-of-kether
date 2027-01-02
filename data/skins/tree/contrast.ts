/**
 * The contrast rules every tree skin must meet
 * (`docs/plans/tree-skins.md` § Accessibility). Pure; a unit test runs it
 * over every registered skin.
 */

import { contrastRatio, hexToRgb } from '@/lib/colour-contrast';

import { resolveTreeSkinFields } from './index';
import type { TreeSkin } from './types';

/** The page's `Substrate` colour, under a board that paints no ground. Mirrors `tailwind.config.ts:void`. */
export const VOID_GROUND = '#0b0a1f';

/** The gold halo behind a card-lit path; `TreeBoard` draws it from this. Not a skin's to change. */
export const CARD_LIT_HALO = { stroke: '#d4a017', opacity: 0.45 } as const;

/** WCAG 2.2 SC 1.4.11, non-text contrast. */
const MIN_STROKE_CONTRAST = 3;
/** Lower than 3:1 on purpose: today's board is 2.46:1, and pure black gives 2.42:1. */
const MIN_HALO_CONTRAST = 2;

const HEX_COLOUR = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

/** The opaque colour a stroke of this opacity shows over the ground. */
function over(stroke: string, opacity: number, ground: string): string {
  const fg = hexToRgb(stroke);
  const bg = hexToRgb(ground);
  const channel = (f: number, b: number): string =>
    Math.round((opacity * f + (1 - opacity) * b) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${channel(fg.r, bg.r)}${channel(fg.g, bg.g)}${channel(fg.b, bg.b)}`;
}

/** SVG clamps an opacity to 0..1; the check refuses one outside it instead of guessing. */
const isOpacity = (opacity: number): boolean => opacity >= 0 && opacity <= 1;

function ratioOver(stroke: string, opacity: number, ground: string): number {
  if (!HEX_COLOUR.test(stroke) || !HEX_COLOUR.test(ground) || !isOpacity(opacity)) {
    return Number.NaN;
  }
  return contrastRatio(over(stroke, opacity, ground), ground);
}

export interface TreeSkinContrast {
  /** Resting path stroke, its opacity applied, against the ground. */
  readonly path: number;
  /** Node ring, its opacity applied, against the ground. */
  readonly nodeRing: number;
  /** The card-lit path's gold halo against the ground. */
  readonly halo: number;
}

/**
 * The three contrast ratios of a skin. The ground is `tokens.ground`, or
 * the page's `void` when the skin sets none. A ratio is `NaN` when one of
 * its colours is not a hex colour or its opacity is outside 0..1.
 */
export function treeSkinContrast(skin: TreeSkin): TreeSkinContrast {
  const { ground = VOID_GROUND, path, nodeRing } = resolveTreeSkinFields(skin);
  return {
    path: ratioOver(path.stroke, path.opacity, ground),
    nodeRing: ratioOver(nodeRing.stroke, nodeRing.opacity, ground),
    halo: ratioOver(CARD_LIT_HALO.stroke, CARD_LIT_HALO.opacity, ground),
  };
}

/**
 * Checks a skin against the contrast rules. Returns a list of problems;
 * empty when the skin meets them. A colour that is not a hex colour, or an
 * opacity outside 0..1, is a problem: the check cannot read it, so it
 * cannot pass it.
 */
export function checkTreeSkinContrast(skin: TreeSkin): string[] {
  const { ground = VOID_GROUND, path, nodeRing } = resolveTreeSkinFields(skin);
  if (!HEX_COLOUR.test(ground)) {
    return [`tokens.ground ${JSON.stringify(ground)} is not a hex colour`];
  }

  const ratios = treeSkinContrast(skin);
  const problems: string[] = [];
  const check = (
    label: string,
    { stroke, opacity }: { readonly stroke: string; readonly opacity: number },
    ratio: number,
    min: number,
  ): void => {
    if (!HEX_COLOUR.test(stroke)) {
      problems.push(`${label} ${JSON.stringify(stroke)} is not a hex colour`);
    } else if (!isOpacity(opacity)) {
      problems.push(`${label} opacity ${opacity} must be between 0 and 1`);
    } else if (!(ratio >= min)) {
      problems.push(`${label} is ${ratio.toFixed(2)}:1 against ${ground}; it needs ${min}:1`);
    }
  };
  check('path stroke', path, ratios.path, MIN_STROKE_CONTRAST);
  check('node ring', nodeRing, ratios.nodeRing, MIN_STROKE_CONTRAST);
  check('card-lit halo', CARD_LIT_HALO, ratios.halo, MIN_HALO_CONTRAST);
  return problems;
}

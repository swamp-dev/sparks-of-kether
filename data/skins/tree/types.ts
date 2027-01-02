/**
 * Tree skin manifests (#415). A tree skin draws the same board (ten
 * Sefirot, 22 paths, fixed positions) as a different tree. The format is
 * defined in `docs/plans/tree-skins.md` § Skin format; the envelope it
 * extends is `SkinManifestBase` in `../types`.
 */

import type { SkinManifestBase } from '../types';

/** The resting stroke of a path. The card-lit gradient and its gold halo are not a skin's to change. */
export interface TreeSkinPathTokens {
  /** Hex colour: the contrast check reads nothing else. */
  readonly stroke?: string;
  readonly opacity?: number;
  /** viewBox units. */
  readonly width?: number;
  readonly linecap?: 'butt' | 'round' | 'square';
  /** An SVG `stroke-dasharray`: '4 2'. */
  readonly dash?: string;
}

/** The outer ring of each Sefirah disc. */
export interface TreeSkinNodeRingTokens {
  /** Hex colour. */
  readonly stroke?: string;
  readonly opacity?: number;
}

export interface TreeSkin extends SkinManifestBase {
  readonly kind: 'tree';
  /** Every token is optional: a missing one comes from the classic skin. */
  readonly tokens?: {
    /**
     * One flat, dark hex colour, painted as a rect behind everything else.
     * Unset, the board paints no ground and sits on the page's `void`.
     */
    readonly ground?: string;
    readonly path?: TreeSkinPathTokens;
    readonly nodeRing?: TreeSkinNodeRingTokens;
  };
  /** Default `true`. */
  readonly starfield?: boolean;
  /**
   * File names of SVG files under `public/skins/tree/<id>/`, each drawn
   * across the whole `0 0 400 620` viewBox. A skin that sets one ships an
   * asset file, so it must name its `provenance.licenceFile`.
   */
  readonly layers?: {
    /** Drawn under the paths. */
    readonly backdrop?: string;
    /** Drawn over the paths and under the player tokens and the nodes. */
    readonly foreground?: string;
  };
  /** Reserved: `validateTreeSkin` rejects a skin that sets it, and nothing renders it. */
  readonly layout?: unknown;
  /** Reserved, as `layout`. */
  readonly nodeFrame?: unknown;
  /** Reserved, as `layout`. */
  readonly motion?: unknown;
}

/** The registered tree skins. */
export type TreeSkinId = 'classic';

/** A tree skin with every missing field filled from the classic skin: what the board draws. */
export interface ResolvedTreeSkin {
  readonly id: string;
  /** Absent when the skin paints no ground. */
  readonly ground?: string;
  readonly path: TreeSkinPathTokens & {
    readonly stroke: string;
    readonly opacity: number;
    readonly width: number;
  };
  readonly nodeRing: { readonly stroke: string; readonly opacity: number };
  readonly starfield: boolean;
  /** URL paths of the layer files. */
  readonly layers: { readonly backdrop?: string; readonly foreground?: string };
}

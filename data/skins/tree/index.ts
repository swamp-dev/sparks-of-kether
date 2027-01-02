/**
 * Tree skin registry (#415). Ships to the browser: `TreeBoard` imports
 * it, so nothing here may import a `node:` module.
 *
 * Adding a skin: write `data/skins/tree/<id>.ts`, list it in `TREE_SKINS`
 * and add its id to `TreeSkinId`. The unit test validates every entry and
 * checks its contrast.
 */

import { CLASSIC_NODE_RING, CLASSIC_PATH, classic } from './classic';
import type { ResolvedTreeSkin, TreeSkin, TreeSkinId } from './types';

export type { ResolvedTreeSkin, TreeSkin, TreeSkinId } from './types';

export const DEFAULT_TREE_SKIN_ID: TreeSkinId = 'classic';

/** Every entry's id must be in `TreeSkinId`. */
export const TREE_SKINS: readonly (TreeSkin & { readonly id: TreeSkinId })[] = [classic];

/** URL path of a skin's layer file. */
const layerUrl = (skin: TreeSkin, file: string | undefined): string | undefined =>
  file === undefined ? undefined : `/skins/tree/${skin.id}/${file}`;

/**
 * What the board draws for this skin: every field the skin leaves out
 * comes from the classic skin. Classic has no ground and no layers, so
 * those stay absent unless the skin sets them.
 */
export function resolveTreeSkinFields(skin: TreeSkin): ResolvedTreeSkin {
  const ground = skin.tokens?.ground;
  const backdrop = layerUrl(skin, skin.layers?.backdrop);
  const foreground = layerUrl(skin, skin.layers?.foreground);
  return {
    id: skin.id,
    ...(ground !== undefined && { ground }),
    path: { ...CLASSIC_PATH, ...skin.tokens?.path },
    nodeRing: { ...CLASSIC_NODE_RING, ...skin.tokens?.nodeRing },
    starfield: skin.starfield ?? true,
    layers: {
      ...(backdrop !== undefined && { backdrop }),
      ...(foreground !== undefined && { foreground }),
    },
  };
}

/** The resolved skin with this id; an unknown id resolves to the classic skin. */
export function resolveTreeSkin(id: string): ResolvedTreeSkin {
  return resolveTreeSkinFields(TREE_SKINS.find((skin) => skin.id === id) ?? classic);
}

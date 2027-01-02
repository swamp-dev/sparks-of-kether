import { VEIL } from '@/data/colors';

import type { TreeSkin } from './types';

/**
 * The default tree skin: the board as it was before skins (#415),
 * expressed in the skin format. It is also the fallback for every field
 * another skin leaves out, so `tokens.path` and `tokens.nodeRing` are
 * complete here.
 *
 * It sets no `tokens.ground`: the board paints no ground and sits on the
 * page's `Substrate`. It sets no layer, so it ships no asset file and
 * names no `provenance.licenceFile`.
 */
export const CLASSIC_PATH = { stroke: VEIL, opacity: 0.45, width: 1.5 } as const;
export const CLASSIC_NODE_RING = { stroke: VEIL, opacity: 0.6 } as const;

export const classic: TreeSkin & { readonly id: 'classic' } = {
  id: 'classic',
  kind: 'tree',
  name: 'Classic',
  provenance: { maker: 'Sparks of Kether', date: '2026' },
  licence: {
    status: 'project-original',
    basis: 'Drawn in code for this project: strokes, rings and a starfield, with no artwork file.',
    evidence: [],
  },
  tokens: { path: CLASSIC_PATH, nodeRing: CLASSIC_NODE_RING },
  starfield: true,
};

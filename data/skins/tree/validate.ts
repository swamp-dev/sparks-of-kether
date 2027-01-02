import { validateSkinEnvelope } from '../validate';
import type { TreeSkin } from './types';

/** Fields the format names but no ticket renders yet. */
const RESERVED_FIELDS = ['layout', 'nodeFrame', 'motion'] as const;

/**
 * Validates a tree skin: the shared envelope check, then one problem per
 * reserved field that is set. Returns a list of problems; empty when the
 * skin is valid.
 *
 * Pure: it reads no files. A layer is an asset file, so a skin that sets
 * one must name its `provenance.licenceFile`.
 */
export function validateTreeSkin(skin: TreeSkin): string[] {
  const shipsAssets =
    skin.layers?.backdrop !== undefined || skin.layers?.foreground !== undefined;
  const problems = validateSkinEnvelope(skin, shipsAssets);

  for (const field of RESERVED_FIELDS) {
    if (skin[field] !== undefined) {
      problems.push(`${field} is reserved: no tree skin may set it yet`);
    }
  }

  return problems;
}

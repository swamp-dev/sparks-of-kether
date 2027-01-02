import type { SkinManifestBase } from './types';

const KEBAB_CASE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/**
 * The check both skin kinds share. Returns a list of problems; empty when
 * the envelope is valid.
 *
 * Reads no files, so any module may import it. For the same reason it
 * cannot see whether the skin ships asset files: the caller says so in
 * `shipsAssets`, and a skin that does must name its `licenceFile`.
 */
export function validateSkinEnvelope(skin: SkinManifestBase, shipsAssets: boolean): string[] {
  const problems: string[] = [];

  if (!KEBAB_CASE.test(skin.id)) {
    problems.push(`id ${JSON.stringify(skin.id)} is not kebab-case`);
  }

  const hasEvidence = skin.licence.evidence.some((entry) => entry.trim() !== '');
  if (skin.licence.status !== 'project-original' && !hasEvidence) {
    problems.push(
      `licence.evidence is empty: a '${skin.licence.status}' skin needs at least one URL`,
    );
  }

  if (shipsAssets && !skin.provenance.licenceFile?.trim()) {
    problems.push('provenance.licenceFile is missing: a skin that ships asset files must name it');
  }

  return problems;
}

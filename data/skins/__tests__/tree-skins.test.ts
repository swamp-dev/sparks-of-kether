import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { VEIL } from '@/data/colors';

import { DEFAULT_TREE_SKIN_ID, TREE_SKINS, resolveTreeSkin, resolveTreeSkinFields } from '../tree';
import { classic } from '../tree/classic';
import { VOID_GROUND, checkTreeSkinContrast, treeSkinContrast } from '../tree/contrast';
import type { TreeSkin } from '../tree/types';
import { validateTreeSkin } from '../tree/validate';

/** A valid skin that sets every tree field a skin may set. */
const fixtureSkin: TreeSkin = {
  id: 'fixture-tree',
  kind: 'tree',
  name: 'Fixture tree',
  provenance: {
    maker: 'Test',
    date: '2027',
    licenceFile: 'assets/skins/tree/fixture-tree/LICENSE.md',
  },
  licence: { status: 'project-original', basis: 'A test fixture.', evidence: [] },
  tokens: {
    ground: '#101820',
    path: { stroke: '#c8e6c9', opacity: 0.8, width: 2, linecap: 'round', dash: '4 2' },
    nodeRing: { stroke: '#ffe0b2', opacity: 0.9 },
  },
  starfield: false,
  layers: { backdrop: 'backdrop.svg', foreground: 'foreground.svg' },
};

/** The smallest valid skin: the envelope and nothing else. */
const bareSkin: TreeSkin = {
  id: 'bare-tree',
  kind: 'tree',
  name: 'Bare tree',
  provenance: { maker: 'Test', date: '2027' },
  licence: { status: 'project-original', basis: 'A test fixture.', evidence: [] },
};

describe('tree skin registry', () => {
  it('registers classic as the default skin', () => {
    expect(DEFAULT_TREE_SKIN_ID).toBe('classic');
    expect(TREE_SKINS.map((skin) => skin.id)).toContain('classic');
    expect(new Set(TREE_SKINS.map((skin) => skin.id)).size).toBe(TREE_SKINS.length);
  });

  it("classic is today's board: veil strokes, starfield on, no ground, no layers", () => {
    expect(resolveTreeSkin('classic')).toEqual({
      id: 'classic',
      path: { stroke: VEIL, opacity: 0.45, width: 1.5 },
      nodeRing: { stroke: VEIL, opacity: 0.6 },
      starfield: true,
      layers: {},
    });
  });

  it('resolves an unknown skin id to classic', () => {
    expect(resolveTreeSkin('no-such-skin')).toEqual(resolveTreeSkin('classic'));
    expect(resolveTreeSkin('no-such-skin').id).toBe('classic');
  });

  it('fills every field a skin leaves out from classic', () => {
    const classic = resolveTreeSkin('classic');
    expect(resolveTreeSkinFields(bareSkin)).toEqual({ ...classic, id: 'bare-tree' });

    const partial = resolveTreeSkinFields({
      ...bareSkin,
      tokens: { path: { width: 3 }, nodeRing: { opacity: 1 } },
    });
    expect(partial.path).toEqual({ ...classic.path, width: 3 });
    expect(partial.nodeRing).toEqual({ ...classic.nodeRing, opacity: 1 });
    expect(partial.starfield).toBe(true);
  });

  it("keeps a skin's own values and resolves its layers to URLs", () => {
    expect(resolveTreeSkinFields(fixtureSkin)).toEqual({
      id: 'fixture-tree',
      ground: '#101820',
      path: { stroke: '#c8e6c9', opacity: 0.8, width: 2, linecap: 'round', dash: '4 2' },
      nodeRing: { stroke: '#ffe0b2', opacity: 0.9 },
      starfield: false,
      layers: {
        backdrop: '/skins/tree/fixture-tree/backdrop.svg',
        foreground: '/skins/tree/fixture-tree/foreground.svg',
      },
    });
  });
});

describe('validateTreeSkin', () => {
  it('every registered tree skin passes validation', () => {
    expect(TREE_SKINS.length).toBeGreaterThan(0);
    for (const skin of TREE_SKINS) {
      expect(validateTreeSkin(skin), skin.id).toEqual([]);
    }
    expect(validateTreeSkin(fixtureSkin)).toEqual([]);
    expect(validateTreeSkin(bareSkin)).toEqual([]);

    // No licence evidence: the envelope check reports it.
    const noEvidence: TreeSkin = {
      ...bareSkin,
      licence: { status: 'cc0', basis: 'A test fixture.', evidence: [] },
    };
    expect(validateTreeSkin(noEvidence)).toEqual([expect.stringContaining('licence.evidence')]);

    // A layer is an asset file, so the skin must name its licence file.
    for (const layers of [{ backdrop: 'backdrop.svg' }, { foreground: 'foreground.svg' }]) {
      const noLicenceFile: TreeSkin = { ...bareSkin, layers };
      expect(validateTreeSkin(noLicenceFile)).toEqual([
        expect.stringContaining('provenance.licenceFile'),
      ]);
    }
  });

  it('rejects a skin that sets a reserved field', () => {
    for (const field of ['layout', 'nodeFrame', 'motion'] as const) {
      const skin: TreeSkin = { ...bareSkin, [field]: {} };
      expect(validateTreeSkin(skin), field).toEqual([expect.stringContaining(field)]);
    }
    const all: TreeSkin = { ...bareSkin, layout: 'b', nodeFrame: 'ring.svg', motion: false };
    expect(validateTreeSkin(all)).toHaveLength(3);
  });
});

describe('tree skin contrast', () => {
  /** A ground light enough that pale strokes and the gold halo vanish on it. */
  const lightGround: TreeSkin = { ...bareSkin, tokens: { ground: '#e8e8f0' } };

  it('every registered skin meets 3:1 for path stroke and node ring', () => {
    for (const skin of TREE_SKINS) {
      const { path, nodeRing } = treeSkinContrast(skin);
      expect(path, `${skin.id} path`).toBeGreaterThanOrEqual(3);
      expect(nodeRing, `${skin.id} node ring`).toBeGreaterThanOrEqual(3);
      expect(checkTreeSkinContrast(skin), skin.id).toEqual([]);
    }
    // With a ground of its own, and without one (the page's void).
    expect(checkTreeSkinContrast(fixtureSkin)).toEqual([]);
    expect(checkTreeSkinContrast(bareSkin)).toEqual([]);

    const problems = checkTreeSkinContrast(lightGround);
    expect(problems).toEqual(
      expect.arrayContaining([
        expect.stringContaining('path stroke'),
        expect.stringContaining('node ring'),
      ]),
    );

    // An opacity SVG would clamp: 45 meant as a percentage draws a solid
    // dark stroke, so the check must not read it as a bright one.
    const percent: TreeSkin = {
      ...bareSkin,
      tokens: {
        path: { stroke: '#101030', opacity: 45 },
        nodeRing: { stroke: '#101030', opacity: -1 },
      },
    };
    expect(treeSkinContrast(percent).path).toBeNaN();
    expect(checkTreeSkinContrast(percent)).toEqual([
      expect.stringContaining('path stroke opacity 45'),
      expect.stringContaining('node ring opacity -1'),
    ]);

    // A stroke too faint for its own dark ground fails too.
    const faint: TreeSkin = { ...bareSkin, tokens: { path: { opacity: 0.1 } } };
    expect(checkTreeSkinContrast(faint)).toEqual([expect.stringContaining('path stroke')]);
  });

  it('every registered skin keeps the card-lit halo at 2:1 or better', () => {
    for (const skin of TREE_SKINS) {
      expect(treeSkinContrast(skin).halo, skin.id).toBeGreaterThanOrEqual(2);
    }
    // Today's board: the gold halo on the page's void.
    expect(treeSkinContrast(classic).halo).toBeCloseTo(2.46, 1);
    expect(treeSkinContrast(fixtureSkin).halo).toBeGreaterThanOrEqual(2);

    expect(treeSkinContrast(lightGround).halo).toBeLessThan(2);
    expect(checkTreeSkinContrast(lightGround)).toEqual(
      expect.arrayContaining([expect.stringContaining('card-lit halo')]),
    );
  });

  it("falls back to the page's void, the colour tailwind paints the Substrate", () => {
    // Read as text: importing the config would pull the repo root into
    // data's import closure (tests/ci/path-filters.test.ts).
    const config = readFileSync(path.join(process.cwd(), 'tailwind.config.ts'), 'utf8');
    expect(/\bvoid: '(#[0-9a-f]{6})'/.exec(config)?.[1]).toBe(VOID_GROUND);
  });

  it('reports a colour it cannot read instead of passing it', () => {
    const named: TreeSkin = { ...bareSkin, tokens: { path: { stroke: 'white' } } };
    expect(checkTreeSkinContrast(named)).toEqual([expect.stringContaining('path stroke')]);
    const badGround: TreeSkin = { ...bareSkin, tokens: { ground: 'rgb(0 0 0)' } };
    expect(checkTreeSkinContrast(badGround)).toEqual([expect.stringContaining('ground')]);
  });
});

import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';

import { VEIL } from '@/data/colors';
import type { TreeSkin } from '@/data/skins/tree';
import { makeState } from '@/test/fixtures';

import { TreeBoard } from '../TreeBoard';

const base: TreeSkin = {
  id: 'fixture-tree',
  kind: 'tree',
  name: 'Fixture tree',
  provenance: {
    maker: 'Test',
    date: '2027',
    licenceFile: 'assets/skins/tree/fixture-tree/LICENSE.md',
  },
  licence: { status: 'project-original', basis: 'A test fixture.', evidence: [] },
};

/** Both layers and a resting path stroke of its own. */
const layered: TreeSkin = {
  ...base,
  tokens: {
    path: { stroke: '#c8e6c9', opacity: 0.8, width: 2, linecap: 'round', dash: '4 2' },
    nodeRing: { stroke: '#ffe0b2', opacity: 0.9 },
  },
  layers: { backdrop: 'backdrop.svg', foreground: 'foreground.svg' },
};

/** The visible line of a path: the last line in its group (the hit line and the halo come first). */
const visibleLine = (container: HTMLElement, pathNumber: number): Element => {
  const lines = container.querySelectorAll(`[data-path="${pathNumber}"] line`);
  const line = lines[lines.length - 1];
  if (!line) throw new Error(`no line for path ${pathNumber}`);
  return line;
};

const outerRing = (container: HTMLElement, key: string): Element => {
  const ring = container.querySelector(`[data-sefirah="${key}"] circle`);
  if (!ring) throw new Error(`no ring for ${key}`);
  return ring;
};

/** The starfield is the one decorative group directly under the svg. */
const STARFIELD = 'svg > g[aria-hidden="true"]';

describe('TreeBoard skin', () => {
  it('renders skin layers aria-hidden, the foreground between the paths and the players', () => {
    const { container } = render(<TreeBoard state={makeState()} skin={layered} />);
    const svg = container.querySelector('svg');
    const order = Array.from(svg?.children ?? [])
      .map((child) => child.getAttribute('data-layer'))
      .filter((layer) => layer !== null);
    expect(order).toEqual(['backdrop', 'paths', 'foreground', 'players', 'nodes']);

    const files = { backdrop: 'backdrop.svg', foreground: 'foreground.svg' };
    for (const [layer, file] of Object.entries(files)) {
      const image = svg?.querySelector(`[data-layer="${layer}"]`);
      expect(image?.tagName.toLowerCase()).toBe('image');
      expect(image).toHaveAttribute('href', `/skins/tree/fixture-tree/${file}`);
      expect(image).toHaveAttribute('aria-hidden', 'true');
      expect(image).toHaveAttribute('pointer-events', 'none');
      // The layer covers the whole viewBox.
      expect(image).toHaveAttribute('x', '0');
      expect(image).toHaveAttribute('y', '0');
      expect(image).toHaveAttribute('width', '400');
      expect(image).toHaveAttribute('height', '620');
    }
  });

  it('renders no layer for a skin that sets none', () => {
    const { container } = render(<TreeBoard state={makeState()} />);
    expect(container.querySelector('image')).toBeNull();
    expect(container.querySelector('[data-layer="backdrop"]')).toBeNull();
    expect(container.querySelector('[data-layer="foreground"]')).toBeNull();
  });

  it("draws a resting path with the skin's stroke", () => {
    const { container } = render(<TreeBoard skin={layered} />);
    const line = visibleLine(container, 11);
    expect(line).toHaveAttribute('stroke', '#c8e6c9');
    expect(line).toHaveAttribute('stroke-opacity', '0.8');
    expect(line).toHaveAttribute('stroke-width', '2');
    expect(line).toHaveAttribute('stroke-linecap', 'round');
    expect(line).toHaveAttribute('stroke-dasharray', '4 2');
  });

  it('draws the classic stroke when no skin is given, and for a field the skin leaves out', () => {
    for (const skin of [undefined, { ...base, tokens: { path: { width: 3 } } }]) {
      const { container, unmount } = render(skin ? <TreeBoard skin={skin} /> : <TreeBoard />);
      const line = visibleLine(container, 11);
      expect(line).toHaveAttribute('stroke', VEIL);
      expect(line).toHaveAttribute('stroke-opacity', '0.45');
      expect(line).toHaveAttribute('stroke-width', skin ? '3' : '1.5');
      expect(line).not.toHaveAttribute('stroke-linecap');
      expect(line).not.toHaveAttribute('stroke-dasharray');
      unmount();
    }
  });

  it('keeps the card-lit gradient and its gold halo whatever the skin', () => {
    // Path 11 (Kether - Chokmah) carries arcanum 0, the Fool.
    const { container } = render(<TreeBoard skin={layered} highlightedCard={0} />);
    const group = container.querySelector('[data-card-lit="true"]');
    expect(group).not.toBeNull();
    const lines = group?.querySelectorAll('line') ?? [];
    const line = lines[lines.length - 1];
    expect(line?.getAttribute('stroke')).toMatch(/^url\(#card-lit-/);
    expect(line).toHaveAttribute('stroke-opacity', '0.95');
    expect(line).toHaveAttribute('stroke-width', '3.5');
    expect(line).not.toHaveAttribute('stroke-linecap');
    expect(line).not.toHaveAttribute('stroke-dasharray');
    expect(group?.querySelector('line[stroke="#d4a017"]')).not.toBeNull();
  });

  it("draws each node's outer ring with the skin's ring", () => {
    const skinned = render(<TreeBoard skin={layered} />);
    expect(outerRing(skinned.container, 'kether')).toHaveAttribute('stroke', '#ffe0b2');
    expect(outerRing(skinned.container, 'kether')).toHaveAttribute('stroke-opacity', '0.9');
    skinned.unmount();

    const plain = render(<TreeBoard />);
    expect(outerRing(plain.container, 'kether')).toHaveAttribute('stroke', VEIL);
    expect(outerRing(plain.container, 'kether')).toHaveAttribute('stroke-opacity', '0.6');
  });

  it('paints a ground rect, behind everything else, only when the skin sets one', () => {
    const plain = render(<TreeBoard />);
    expect(plain.container.querySelector('svg rect')).toBeNull();
    plain.unmount();

    const skin: TreeSkin = { ...layered, tokens: { ground: '#101820' } };
    const { container } = render(<TreeBoard state={makeState()} skin={skin} />);
    const svg = container.querySelector('svg');
    const rects = svg?.querySelectorAll('rect') ?? [];
    expect(rects).toHaveLength(1);
    const ground = rects[0];
    expect(ground).toHaveAttribute('fill', '#101820');
    expect(ground).toHaveAttribute('width', '400');
    expect(ground).toHaveAttribute('height', '620');
    expect(ground).toHaveAttribute('aria-hidden', 'true');
    expect(ground).toHaveAttribute('pointer-events', 'none');
    // First painted child: only <title> and <defs> precede it.
    const painted = Array.from(svg?.children ?? []).filter(
      (child) => !['title', 'defs'].includes(child.tagName.toLowerCase()),
    );
    expect(painted[0]).toBe(ground);
  });

  it('draws the starfield unless the skin turns it off', () => {
    const on = render(<TreeBoard />);
    expect(on.container.querySelector(STARFIELD)).not.toBeNull();
    on.unmount();

    const off = render(<TreeBoard skin={{ ...base, starfield: false }} />);
    expect(off.container.querySelector(STARFIELD)).toBeNull();
  });
});

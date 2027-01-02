import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import { TreeBoard } from '../TreeBoard';
import { contrastTextColour } from '../contrast-text-colour';
import { letterByKey, paths, sefirahByKey, sefirot } from '@/data';
import { NODE_RADIUS, treeNodeLayout } from '@/data/tree-layout';
import { makePlayer, makeState } from '@/test/fixtures';

describe('TreeBoard', () => {
  it('renders an accessible SVG root using the figure pattern', () => {
    // role=figure + child <title> exposes the overall description while
    // leaving per-node and per-path aria-labels reachable to AT.
    const { container } = render(<TreeBoard />);
    const svg = container.querySelector('svg');
    expect(svg).not.toBeNull();
    expect(svg).toHaveAttribute('role', 'figure');
    const title = svg?.querySelector('title');
    expect(title?.textContent).toMatch(/tree of life/i);
  });

  it('renders all 10 Sefirot — each labelled with Hebrew script (#401 reversed)', () => {
    // #401 reversed: the visible disc label is now the Hebrew script
    // (כתר, חכמה, בינה, …) rendered in Frank Ruhl Libre, not the
    // Latin transliteration. The aria-label on the <g> keeps the
    // englishName + position number for screen-reader gloss.
    const { container } = render(<TreeBoard />);
    // Precondition: with no `state` prop the player-token layer is
    // omitted entirely, so the only text descendants of each node
    // <g> are the Hebrew <text> elements. If a future change ever
    // nests tokens under the node group, this assertion will fail
    // loudly instead of leaking an initial into the visibleText
    // comparison below.
    expect(container.querySelectorAll('[data-layer="players"]')).toHaveLength(0);
    for (const sefirah of sefirot) {
      const node = container.querySelector(`[data-sefirah="${sefirah.key}"]`);
      expect(node, `node for ${sefirah.key}`).not.toBeNull();
      expect(node?.textContent).toContain(sefirah.hebrewName);
      expect(node?.textContent).not.toContain(sefirah.transliteration);
      // The visible textContent of the node is exactly the Hebrew
      // name (whitespace-normalised).
      const visibleText = (node?.textContent ?? '').replace(/\s+/g, '').trim();
      expect(visibleText).toBe(sefirah.hebrewName.replace(/\s+/g, ''));
    }
  });

  it('aria-label on each Sefirah keeps the position number for screen-reader orientation (#214)', () => {
    // Visual decluttering removes the Hebrew + number from VISIBLE
    // text, but the AT layer keeps the position number so a screen-
    // reader user can answer "where am I in the 1-10 descent?"
    // without memory. Hebrew is intentionally dropped — the data
    // layer's `hebrewName` is not part of the AT contract here.
    const { container } = render(<TreeBoard />);
    for (const sefirah of sefirot) {
      const node = container.querySelector(`[data-sefirah="${sefirah.key}"]`);
      const label = node?.getAttribute('aria-label') ?? '';
      expect(label).toContain(sefirah.englishName);
      expect(label).toContain(String(sefirah.number));
      expect(label).not.toContain(sefirah.hebrewName);
    }
  });

  it('the nodes layer renders Hebrew text with lang="he" on each Sefirah (#401 reversed)', () => {
    // Each Sefirah <text> carries lang="he" for correct semantic
    // marking of the Hebrew script. Scoped to data-layer="nodes".
    const { container } = render(<TreeBoard />);
    const hebrewInNodes = container.querySelectorAll('[data-layer="nodes"] [lang="he"]');
    expect(hebrewInNodes.length).toBe(10);
  });

  it('renders all 22 paths with labels carrying number, letter, and arcanum', () => {
    const { container } = render(<TreeBoard />);
    for (const path of paths) {
      const edge = container.querySelector(`[data-path="${path.number}"]`);
      expect(edge, `path ${path.number}`).not.toBeNull();
      const label = edge?.getAttribute('aria-label') ?? '';
      const letter = letterByKey(path.letterKey);
      const fromName = sefirahByKey(path.from).englishName;
      const toName = sefirahByKey(path.to).englishName;
      expect(label).toContain(`Path ${path.number}`);
      expect(label).toContain(letter.name);
      expect(label).toContain(`Arcanum ${path.arcanumNumber}`);
      expect(label).toContain(fromName);
      expect(label).toContain(toName);
    }
  });

  // #505: the per-path number badge layer (#136) was removed in
  // favour of relying on each path's `aria-label` for AT and the
  // path's stroke colour / connecting Sefirot for sighted players.
  // The contract is now: NO `[data-path-label]` element exists in
  // the rendered tree, at any viewport.
  it('does not render path-number badges (#505 declutter)', () => {
    const { container } = render(<TreeBoard />);
    const labels = container.querySelectorAll('[data-path-label]');
    expect(labels.length).toBe(0);
  });

  it('renders path lines below nodes — no path-labels layer (#505)', () => {
    // Post-#505 SVG layer contract: [paths] → [nodes]. The
    // `path-labels` layer is gone; the path-number information
    // remains on each `<line>`'s `aria-label` for AT.
    const { container } = render(<TreeBoard />);
    const svg = container.querySelector('svg');
    const layerOrder = Array.from(svg?.children ?? [])
      .map((child) => child.getAttribute('data-layer'))
      .filter((l): l is string => l !== null);
    const pathsIdx = layerOrder.indexOf('paths');
    const nodesIdx = layerOrder.indexOf('nodes');
    expect(pathsIdx).toBeGreaterThanOrEqual(0);
    expect(nodesIdx).toBeGreaterThan(pathsIdx);
    expect(layerOrder.indexOf('path-labels')).toBe(-1);
  });

  // #505: the breath halo's `backgroundColor: sefirah.color` overlay
  // was the source of a perceptual middle-fade behind each Sefirah
  // name. Removing the dot's fill keeps the box-shadow halo (which
  // radiates outward through the per-Sefirah `shadow-glow-{key}`
  // token) but stops the small coloured dot from mixing with the SVG
  // disc fill where the text sits. Pin the contract: halo dots must
  // carry no inline backgroundColor (or transparent) so the text
  // stays unobscured.
  it('breath halos do not paint a coloured dot over the Sefirah text (#505)', () => {
    const { container } = render(<TreeBoard state={makeState()} />);
    const halos = container.querySelectorAll<HTMLElement>('[data-breath-halo]');
    expect(halos.length).toBeGreaterThan(0);
    for (const halo of halos) {
      const bg = halo.style.backgroundColor;
      expect(bg, `halo ${halo.dataset.breathHalo} backgroundColor`).toBe('');
    }
  });

  // #505: regression pin — each Sefirah's name `<text>` must use the
  // helper-derived contrast colour (`#0e1320` or `#f8f8ff`) so the
  // text is readable against the disc fill regardless of how the
  // halo layering above evolves. Without this pin, a future change
  // to the halo or text could quietly slide the fill toward a
  // mid-luminance colour and degrade legibility on light/dark discs.
  it('Sefirah name text uses the contrast helper for fill (#505)', () => {
    const { container } = render(<TreeBoard />);
    for (const sefirah of sefirot) {
      const node = container.querySelector(`[data-sefirah="${sefirah.key}"]`);
      const text = node?.querySelector('text');
      const expected = contrastTextColour(sefirah.color);
      expect(text?.getAttribute('fill'), `text fill for ${sefirah.key}`).toBe(expected);
    }
  });

  // #505: hover/focus glow contract — every Sefirah carries a
  // `[data-hover-glow]` span (in the state-mounted overlay) wearing
  // the matching `peer-hover:shadow-glow-{key}` and
  // `peer-focus-visible:shadow-glow-{key}` Tailwind utilities. The
  // span sits AFTER the `.peer` button so the peer selectors resolve
  // correctly. Tailwind JIT relies on the literal class names being
  // present in source.
  it('renders a hover/focus glow span per Sefirah with peer-hover and peer-focus-visible classes (#505)', () => {
    const { container } = render(<TreeBoard state={makeState()} />);
    for (const sefirah of sefirot) {
      const glow = container.querySelector(`[data-hover-glow="${sefirah.key}"]`);
      expect(glow, `hover glow for ${sefirah.key}`).not.toBeNull();
      const className = glow?.className ?? '';
      expect(className).toContain(`peer-hover:shadow-glow-${sefirah.key}`);
      expect(className).toContain(`peer-focus-visible:shadow-glow-${sefirah.key}`);
    }
  });

  // #289: Sefirah English-name labels were rendered BELOW each
  // circle (y = cy + NODE_RADIUS + 14), forcing the eye to make two
  // saccades — one to the colour disc, one to the name underneath.
  // Pull the label INSIDE the circle so identification is single-
  // glance. Each label <text>'s `y` must sit within the vertical
  // span of its node's circle ([cy - r, cy + r]), and the
  // `dominantBaseline` must place the text centred so the visual
  // baseline matches `cy` rather than offsetting by the font box.
  it('renders each Sefirah label INSIDE its circle (#289)', () => {
    const { container } = render(<TreeBoard />);
    const NODE_RADIUS = 28;
    const layout: Record<string, { cy: number }> = {
      kether: { cy: 60 },
      chokmah: { cy: 150 },
      binah: { cy: 150 },
      chesed: { cy: 280 },
      gevurah: { cy: 280 },
      tiferet: { cy: 340 },
      netzach: { cy: 430 },
      hod: { cy: 430 },
      yesod: { cy: 490 },
      malkuth: { cy: 560 },
    };
    for (const sefirah of sefirot) {
      const node = container.querySelector(`[data-sefirah="${sefirah.key}"]`);
      expect(node, `node for ${sefirah.key}`).not.toBeNull();
      const text = node?.querySelector('text');
      expect(text, `label text for ${sefirah.key}`).not.toBeNull();
      const yAttr = text?.getAttribute('y');
      expect(yAttr, `y attr on ${sefirah.key} label`).not.toBeNull();
      const y = Number(yAttr);
      const entry = layout[sefirah.key];
      expect(entry, `layout for ${sefirah.key}`).toBeDefined();
      const cy = entry?.cy ?? 0;
      expect(y).toBeGreaterThanOrEqual(cy - NODE_RADIUS);
      expect(y).toBeLessThanOrEqual(cy + NODE_RADIUS);
      // dominant-baseline must centre the glyph box on `y` so the
      // visual centre matches the geometric centre of the circle.
      expect(text?.getAttribute('dominant-baseline')).toBe('middle');
    }
  });

  it('matches snapshot (geometry stability guard)', () => {
    const { container } = render(<TreeBoard />);
    expect(container.firstChild).toMatchSnapshot();
  });
});

// #384: the Sefirah click target on the Tree is mode-aware. Without an
// `onSefirahClick` handler (the default — used by `/codex` and the
// /demo route), each node renders an `<a href="/sefirah/{key}">` so
// click navigates to the Codex detail page. With an `onSefirahClick`
// handler (the /play mount), the node instead renders a `<button>`
// that fires the handler — no navigation, no game-state loss.
describe('TreeBoard — #384 mode-aware Sefirah click', () => {
  it('without onSefirahClick: renders <a href="/sefirah/{key}"> per node (Codex navigation default)', () => {
    const { container } = render(<TreeBoard state={makeState()} />);
    const links = container.querySelectorAll<HTMLAnchorElement>('a[data-sefirah-link]');
    expect(links.length).toBe(10);
    for (const link of links) {
      const key = link.getAttribute('data-sefirah-link');
      expect(link.getAttribute('href')).toBe(`/sefirah/${key}`);
    }
    expect(container.querySelectorAll('button[data-sefirah-link]').length).toBe(0);
  });

  it('with onSefirahClick: renders <button> per node (no href, no anchor)', () => {
    const onSefirahClick = vi.fn();
    const { container } = render(<TreeBoard state={makeState()} onSefirahClick={onSefirahClick} />);
    const buttons = container.querySelectorAll<HTMLButtonElement>('button[data-sefirah-link]');
    expect(buttons.length).toBe(10);
    expect(container.querySelectorAll('a[data-sefirah-link]').length).toBe(0);
    for (const button of buttons) {
      expect(button.getAttribute('type')).toBe('button');
    }
  });

  it('clicking a node with onSefirahClick fires the handler with the Sefirah key — no navigation', () => {
    const onSefirahClick = vi.fn();
    const { container } = render(<TreeBoard state={makeState()} onSefirahClick={onSefirahClick} />);
    const tiferetButton = container.querySelector<HTMLButtonElement>(
      'button[data-sefirah-link="tiferet"]',
    );
    expect(tiferetButton).not.toBeNull();
    if (tiferetButton === null) return;
    fireEvent.click(tiferetButton);
    expect(onSefirahClick).toHaveBeenCalledTimes(1);
    expect(onSefirahClick).toHaveBeenCalledWith('tiferet');
  });
});

// #348: a token at Yesod sat on Malkuth's top edge and was painted
// under it (the player layer draws before the node layer), so it was
// mostly hidden. Pin the geometry for every Sefirah and every group
// size the board can show: no token, including the active ring, may
// touch any Sefirah circle, and tokens sharing a node must not touch
// each other.
describe('TreeBoard — #348 player tokens stay clear of the nodes', () => {
  const TOKEN_RADIUS = 10;
  const ACTIVE_RING_RADIUS = TOKEN_RADIUS + 3;
  const VIEW_W = 400;
  const VIEW_H = 620;

  function nodeCentres(container: HTMLElement): { key: string; x: number; y: number }[] {
    return sefirot.map((sefirah) => {
      const circle = container.querySelector(`[data-sefirah="${sefirah.key}"] circle`);
      return {
        key: sefirah.key,
        x: Number(circle?.getAttribute('cx')),
        y: Number(circle?.getAttribute('cy')),
      };
    });
  }

  function tokenCentres(container: HTMLElement): { id: string; x: number; y: number }[] {
    return Array.from(container.querySelectorAll<SVGGElement>('[data-player]')).map((group) => {
      const disc = group.querySelector(`circle[r="${TOKEN_RADIUS}"]`);
      return {
        id: group.dataset.player ?? '',
        x: Number(disc?.getAttribute('cx')),
        y: Number(disc?.getAttribute('cy')),
      };
    });
  }

  function renderGroup(position: (typeof sefirot)[number]['key'], size: number): HTMLElement {
    const players = Array.from({ length: size }, (_, i) =>
      makePlayer({ id: `p${i}`, name: `Player ${i}`, position }),
    );
    return render(<TreeBoard state={makeState({}, { players })} activePlayerId="p0" />).container;
  }

  for (const sefirah of sefirot) {
    for (const size of [1, 2, 3, 4, 5, 6]) {
      it(`${size} token(s) at ${sefirah.key} clear every node and each other`, () => {
        const container = renderGroup(sefirah.key, size);
        const nodes = nodeCentres(container);
        const tokens = tokenCentres(container);
        expect(tokens).toHaveLength(size);
        for (const token of tokens) {
          for (const node of nodes) {
            const distance = Math.hypot(token.x - node.x, token.y - node.y);
            expect(
              distance,
              `token ${token.id} at ${sefirah.key} vs node ${node.key}`,
            ).toBeGreaterThanOrEqual(NODE_RADIUS + ACTIVE_RING_RADIUS);
          }
          expect(token.x - TOKEN_RADIUS, `token ${token.id} left edge`).toBeGreaterThanOrEqual(0);
          expect(token.x + TOKEN_RADIUS, `token ${token.id} right edge`).toBeLessThanOrEqual(
            VIEW_W,
          );
          expect(token.y + TOKEN_RADIUS, `token ${token.id} bottom edge`).toBeLessThanOrEqual(
            VIEW_H,
          );
        }
        for (const [i, a] of tokens.entries()) {
          for (const b of tokens.slice(i + 1)) {
            expect(
              Math.hypot(a.x - b.x, a.y - b.y),
              `tokens ${a.id} and ${b.id} at ${sefirah.key}`,
            ).toBeGreaterThanOrEqual(TOKEN_RADIUS * 2);
          }
        }
      });
    }
  }

  // Pin the placement itself, not only the clearance: at Yesod the
  // tokens flank the node at its height, in player order from left
  // to right, the odd one on the right.
  it('tokens at Yesod flank the node in player order', () => {
    const yesod = treeNodeLayout.yesod;
    for (const size of [1, 2, 3, 4, 5, 6]) {
      const tokens = tokenCentres(renderGroup('yesod', size));
      expect(
        tokens.map((token) => token.id),
        `${size} tokens: order`,
      ).toEqual(Array.from({ length: size }, (_, i) => `p${i}`));
      for (const token of tokens) {
        expect(token.y, `${size} tokens: ${token.id} height`).toBe(yesod.y);
      }
      const xs = tokens.map((token) => token.x);
      expect(xs, `${size} tokens: left to right`).toEqual([...xs].sort((a, b) => a - b));
      expect(
        xs.filter((x) => x < yesod.x),
        `${size} tokens: left side`,
      ).toHaveLength(Math.floor(size / 2));
      expect(
        xs.filter((x) => x > yesod.x),
        `${size} tokens: right side`,
      ).toHaveLength(Math.ceil(size / 2));
    }
  });

  it('every other Sefirah keeps its row below the node, centred on it', () => {
    for (const sefirah of sefirot) {
      if (sefirah.key === 'yesod') continue;
      const node = treeNodeLayout[sefirah.key];
      for (const size of [1, 2, 6]) {
        const tokens = tokenCentres(renderGroup(sefirah.key, size));
        for (const token of tokens) {
          expect(token.y, `${size} at ${sefirah.key}: ${token.id}`).toBeGreaterThan(
            node.y + NODE_RADIUS,
          );
        }
        const xs = tokens.map((token) => token.x);
        expect(xs, `${size} at ${sefirah.key}: left to right`).toEqual(
          [...xs].sort((a, b) => a - b),
        );
        expect(
          xs.reduce((sum, x) => sum + x, 0) / size,
          `${size} at ${sefirah.key}: centred`,
        ).toBeCloseTo(node.x);
      }
    }
  });

  // Flanked tokens lie over the Hod–Malkuth and Netzach–Malkuth
  // paths. The tokens are indicators only: a click on one must reach
  // the path under it.
  it('the player layer takes no pointer events', () => {
    const container = renderGroup('yesod', 6);
    expect(container.querySelector('[data-layer="players"]')?.getAttribute('pointer-events')).toBe(
      'none',
    );
  });

  // Tokens on two neighbouring nodes must not run into each other
  // either: Yesod's tokens sit beside the node, at the height where
  // the rows under Hod and Netzach end.
  it('tokens at Yesod stay clear of tokens at Hod and Netzach', () => {
    for (const neighbour of ['hod', 'netzach'] as const) {
      for (const atNeighbour of [1, 2, 3, 4, 5]) {
        const players = Array.from({ length: 6 }, (_, i) =>
          makePlayer({
            id: `p${i}`,
            name: `Player ${i}`,
            position: i < atNeighbour ? neighbour : 'yesod',
          }),
        );
        const { container, unmount } = render(
          <TreeBoard state={makeState({}, { players })} activePlayerId="p0" />,
        );
        const tokens = tokenCentres(container);
        const atNeighbourNode = tokens.slice(0, atNeighbour);
        const atYesod = tokens.slice(atNeighbour);
        expect(atYesod).toHaveLength(6 - atNeighbour);
        for (const a of atNeighbourNode) {
          for (const b of atYesod) {
            expect(
              Math.hypot(a.x - b.x, a.y - b.y),
              `${atNeighbour} at ${neighbour}: tokens ${a.id} and ${b.id}`,
            ).toBeGreaterThanOrEqual(TOKEN_RADIUS + ACTIVE_RING_RADIUS);
          }
        }
        unmount();
      }
    }
  });
});

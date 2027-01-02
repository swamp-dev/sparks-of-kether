# Plan: skinnable tree

Ticket: #412. Status: plan, no game code changed. Companion plans: tarot
card skins (#410, `docs/plans/tarot-skins.md`) and pantheon image
generation (#409). Neither companion document existed when this one was
written; see [Shared skin system](#shared-skin-system) for how the three
line up.

The owner's request, 2027-01-02: "I also want a skinnable tree, a nordic
tree, an african tree, an oak tree, etc."

A **tree skin** draws the same board as a different tree. The graph (ten
Sefirot, 22 paths, their adjacency) and the rules stay as `design/` and
`reference/` define them.

## Current rendering

### Geometry

`data/tree-layout.ts` is the single source of node geometry: a
`400 × 620` viewBox, three pillars at x = 80 (Severity), 200 (Balance)
and 320 (Mercy), ten `{x, y}` positions in `treeNodeLayout`, and
`NODE_RADIUS = 28`. Three components draw from it:

| Component                                | Where it shows                       | What it draws                                                    |
| ---------------------------------------- | ------------------------------------ | ---------------------------------------------------------------- |
| `components/tree/TreeBoard.tsx`          | `/play` (two mounts), `/demo/tree`   | The interactive board                                            |
| `components/home/Hero.tsx`               | `/`                                  | A decorative tree with halos and the Middle Pillar surge         |
| `components/atmosphere/LobbyBackdrop.tsx` | Behind the lobby                     | A silhouette at 12% opacity                                      |

`components/game/PlayScreen.tsx` also reads `NODE_RADIUS` and
`TREE_VIEW_W` to scale the drag-to-play drop zones to the on-screen SVG
width. Path geometry is not stored: each path is a straight `<line>`
between its two nodes, trimmed by `NODE_RADIUS` at each end
(`trimEndpoints`).

### Layers of `TreeBoard`

All inside one `<svg viewBox="0 0 400 620" role="figure">`, except the
overlay:

1. **Starfield**: a fixed list of small circles in `VEIL`, decorative,
   `aria-hidden`.
2. **`data-layer="paths"`**: per path, a transparent hit line 28 units
   wide (`PATH_HIT_WIDTH`), a gold halo when a move is legal, and the
   visible line. The resting stroke is `VEIL` (`#f8f8ff`) at 0.45
   opacity, 1.5 wide. A path whose card the player is considering takes
   a gradient between its two Sefirot colours, 0.95 opacity, 3.5 wide.
   Each path group carries the drop-zone and `aria-label` attributes.
3. **`data-layer="nodes"`**: per Sefirah, a disc filled with
   `sefirah.color`, a `VEIL` ring, a shared radial "gleam" gradient, an
   inner ring, and the Hebrew name in `--font-hebrew`. The text colour
   comes from `contrastTextColour(sefirah.color)`.
4. **`data-layer="players"`**: player tokens below each node.
5. **`data-layer="tree-overlay"`**: an HTML layer over the SVG with the
   breath halos (`shadow-glow-*` tokens), the per-node link or button,
   the hover glow and the tooltip.

### SVG, CSS and tokens

- **SVG presentation attributes** carry almost everything a skin would
  touch: fills, strokes, opacities, widths, gradients. The colours come
  from `data/sefirot.ts` (the ten Sefirah colours) and `data/colors.ts`
  (`GROUND` `#0e0a1f`, `VEIL` `#f8f8ff`, `TIFERET_GOLD`).
- **Tailwind tokens** (`tailwind.config.ts`) repeat the Sefirah colours
  as `kether` … `malkuth`, add the pillar accents, the `shadow-glow-*`
  scale, and the keyframes (`sefirah-clear-pulse`, `path-travel-pulse`,
  `breath`, `victory-glow`).
- **CSS** (`app/globals.css`) holds only the home-page path surge.
- **Motion and atmosphere** (`docs/motion.md`): the page background is
  the static `Substrate`; `Starfield` and `OrreryBackdrop` sit behind
  the content. Every animation is authored under `motion-safe:`. The
  mobile cost rules forbid `filter: blur`, more than three layered
  box-shadows on one element, and animated filters on viewport-sized
  layers.

### What the baselines pin

- `e2e/visual-regression.spec.ts` compares every public route at three
  viewports (1280×800, 768×1024, 375×667) with `maxDiffPixels: 300`.
  The tree is in `home` (Hero), `demo-tree` and `play-mid-game`
  (TreeBoard), and wherever `LobbyBackdrop` is mounted on `play`.
- `components/tree/__tests__/__snapshots__/TreeBoard.test.tsx.snap`
  pins the board's DOM.

Both pin the current look. A skin system that leaves the default skin
byte-identical changes neither.

## What a skin may change

### Fixed for every skin

- The graph, the rules, the path numbers, letters and arcana.
- The ten Sefirah colours. They identify the nodes across the board, the
  hand, the meters and the Codex, and `reference/sefirot.md` fixes them.
- The Hebrew node labels and every `aria-label`. A skin does not rename
  a Sefirah.
- Node radius, hit geometry, drop zones, player tokens, tooltips and the
  layer order.

### Open to a skin

- The ground behind the tree and whether the starfield shows.
- Artwork layers: a backdrop under the paths (trunk, boughs, roots,
  ground line) and a foreground over the paths and under the nodes
  (leaves, fruit, mist).
- The resting path stroke: colour, opacity, width, line cap, dash.
- The node frame: the ring colour and an optional ornament drawn outside
  the disc.
- One idle motion on the artwork layers.

### May a skin move the nodes?

| Option                                                                 | For                                                                                                                                                  | Against                                                                                                                                                                                                                                 |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A. Fixed layout**: the artwork is drawn to pass through the ten positions | No change to hit lines, drop zones, tokens, tooltips, Hero or LobbyBackdrop. One set of layout tests. Players keep one mental map across skins.     | The tree must suit a three-pillar lattice. Roots get only the 60 units below Malkuth.                                                                                                                                                   |
| **B. Per-skin layout**: a skin supplies its own ten positions          | A tree can take its natural shape.                                                                                                                   | Every geometry consumer must read the skin. Each layout needs checks (inside the viewBox, no overlapping nodes, no path crossing a third node, tokens still visible: see #348). The pillars stop reading as pillars. Baselines multiply. |

**Recommendation: A for the first skins.** The three requested trees all
fit the lattice (see [Candidate skins](#candidate-skins)). The manifest
reserves a `layout` field that the loader rejects, so B can arrive later
without a format change. Paths stay straight lines for the same reason:
curved branches would need new hit and drop-zone geometry.

## Skin format

The manifest, its loader, and the provenance and licence fields belong
to the shared skin mechanism planned in #410. This plan does not define
a second one. It defines the **tree section** of a skin, written against
"the shared skin manifest (#410)". If #410 lands a different shape, the
tree section moves into it unchanged in meaning.

Fields the tree section needs from the shared manifest:

- `id`, `displayName`, `version`.
- **Provenance and licence** per skin and per asset: author or source,
  licence (an SPDX id, or public domain with its evidence), and, for
  generated art, the model and prompt (#409). The repo already keeps
  `LICENSE.md` files beside `assets/rider-waite-cards`,
  `assets/portraits` and `assets/audio`; tree art follows that.
- **Cultural source note**: which tradition a skin borrows from, the
  sources consulted, and the owner's approval (issue or PR link). Empty
  for a botanical skin.

The tree section:

| Field              | Type                                                                                     | Notes                                                                                                             |
| ------------------ | ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `tokens.ground`    | colour, optional                                                                         | Replaces `GROUND` behind the board only.                                                                          |
| `tokens.path`      | `{ stroke, opacity, width, linecap, dash }`, each optional                               | Resting stroke only. The card-lit gradient and the legal-move halo stay.                                          |
| `tokens.nodeRing`  | `{ stroke, opacity }`, optional                                                          | The ring around each disc.                                                                                        |
| `starfield`        | boolean, optional                                                                        | Default `true`.                                                                                                   |
| `layers.backdrop`  | SVG asset, optional                                                                      | Drawn under the paths. ViewBox `0 0 400 620`. `aria-hidden`, no pointer events.                                   |
| `layers.foreground` | SVG asset, optional                                                                     | Drawn over the paths and under the nodes. Same rules. Must keep clear of the node discs and the player tokens.    |
| `nodeFrame`        | SVG symbol, optional                                                                     | Drawn around each node between r = 28 and r = 36. One symbol for all ten nodes.                                   |
| `motion`           | one named animation on a layer, optional                                                 | Applied under `motion-safe:` only.                                                                                |
| `layout`           | reserved                                                                                 | Rejected by the loader until option B is decided.                                                                 |

Rules:

- **Assets are SVG.** A raster texture may be referenced from inside a
  layer's SVG, and then carries its own provenance entry.
- **No labels.** A skin carries no node names or captions. See
  [Open questions](#open-questions) Q4.
- **Fallback.** Every field is optional and falls back to the `classic`
  skin, which is today's look expressed in this format. An unknown skin
  id resolves to `classic`, as an unknown pantheon id resolves to
  Greco-Roman in `lib/settings/pantheon.tsx`.
- **No new tokens in `tailwind.config.ts` per skin.** Skin colours are
  data, applied as SVG attributes.

## Candidate skins

The node placement is the same for every skin under the fixed layout.
It is a statement about where the artwork goes, not about what a
Sefirah means in another tradition:

| Position                       | Nodes                     | Part of the tree          |
| ------------------------------ | ------------------------- | ------------------------- |
| y = 560, centre                | Malkuth                   | Root flare at ground line |
| y = 490, centre                | Yesod                     | Base of the trunk         |
| y = 430, left and right        | Hod, Netzach              | Lowest boughs             |
| y = 340, centre                | Tiferet                   | Main fork of the trunk    |
| y = 280, left and right        | Gevurah, Chesed           | Main boughs               |
| y = 150, left and right        | Binah, Chokmah            | Upper crown               |
| y = 60, centre                 | Kether                    | Top of the crown          |

`reference/correspondences.md` maps Sefirot to planets, colours, body,
stats, letters, arcana, the Four Worlds and Shell keywords. It maps them
to no other tradition's cosmology. Every skin below therefore keeps the
Sefirot as they are and claims no equivalence.

### Classic

Today's board: lattice, starfield, luminous discs. The default and the
fallback.

### Oak

- **Visual idea**: an English oak (_Quercus robur_) in full leaf: a
  short, thick trunk, wide low boughs, a broad rounded crown, lobed
  leaves and acorns in the foreground layer. Warm bark browns on a dark
  green-black ground.
- **Node placement**: as the table. The oak's habit suits it: the low
  boughs at Hod and Netzach spread wide, and the crown is as wide at
  Binah and Chokmah as at Gevurah and Chesed.
- **Tradition borrowed**: none. It is a botanical skin. Oak lore (Celtic,
  Germanic, Greek) stays out unless the owner asks for it.
- **Recommended first**: it carries no cultural question and proves the
  artwork layers.

### Nordic (Yggdrasil)

- **Tradition**: Old Norse, from the Poetic Edda (_Völuspá_,
  _Grímnismál_) and Snorri's Prose Edda (_Gylfaginning_). Modern
  Heathenry (Ásatrú) is a living religion that holds this tree sacred,
  so the skin's content is **the owner's decision** (Q5).
- **Visual idea**: an ash with three great roots, a well at the root, an
  eagle in the crown, a serpent at the root, a squirrel on the trunk and
  four stags among the branches, all of which the two Eddas name. Cold
  palette: ash-grey bark, frost blue, a night ground. Drawn in the
  manner of Viking Age carving only if the owner approves a named style
  and source.
- **Node placement**: as the table. The three roots fan out in the 60
  units below Malkuth, so they are short; the wells and the serpent sit
  in the bottom corners, clear of Malkuth's token area.
- **Not done**: the nine worlds are not assigned to nodes, and no rune
  is placed on a node or path. Neither correspondence is in
  `reference/correspondences.md`; the sources give no fixed list of the
  nine worlds, and the tree has ten nodes. Listed as Q6.

### African tree (baobab)

- **The word "African" is too broad to draw.** The skin must name one
  tree and, if it carries any symbol, one tradition. **The owner's
  decision** (Q7).
- **Recommended reading**: a botanical baobab (_Adansonia digitata_),
  which grows across the savannas of mainland Africa. No religious or
  royal symbols. Display name "Baobab".
- **Visual idea**: the swollen, bottle-shaped trunk, a sparse crown of
  thick, root-like branches, bare in the dry season, against a dusk
  savanna ground in ochre and deep violet. Hanging fruit pods in the
  foreground layer.
- **Node placement**: as the table. The trunk is widest between Yesod
  and Tiferet, so it fills the centre column; the branches leave the
  trunk high, so the Hod and Netzach boughs are drawn as the lowest,
  near-horizontal limbs.
- **If the owner wants a named tradition instead**, each candidate needs
  a cited source and, ideally, a reader from that tradition before any
  art is made. Candidates to research, none of them verified here: the
  Akan adinkra symbols of Ghana, and the iroko in Yoruba tradition. No
  symbol from either is mapped to a Sefirah.

### Others worth proposing

| Skin                    | Visual idea                                                                                           | Tradition and flag                                                                                                                       |
| ----------------------- | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| **Pomegranate**         | An orchard tree with the ten nodes as ripe fruit.                                                     | The game's own tradition: Cordovero's _Pardes Rimonim_ ("Orchard of Pomegranates"). Jewish Kabbalah is living; owner's decision, low risk. |
| **Olive**               | A gnarled, twisted trunk, silver-green leaves.                                                        | Botanical. None borrowed.                                                                                                                |
| **Constellation**       | No trunk: the lattice as a star chart with fine ruled lines, reusing `data/zodiac-constellations.ts`. | None borrowed beyond what the game already uses.                                                                                         |
| **Banyan or Bodhi fig** | Aerial roots dropping from the boughs.                                                                | Sacred in living Hindu and Buddhist practice. Not recommended without the owner's explicit choice and a source review.                   |

## Shared skin system

**One mechanism or two?** One manifest format and one loader (#410), two
**slots**: a card skin and a tree skin. A manifest may fill either slot
or both, so a themed pack (a Nordic tree with a matching deck) is one
skin, and a player can still mix an oak tree with Marseille cards. The
pantheon setting stays separate: it changes text and avatars, not art.
Generated art (#409) arrives as assets inside a skin.

**Selection: per player.** A skin is cosmetic and changes no game state,
so each player picks their own, as they pick a pantheon today.

**Storage: local.** `localStorage` key `sok.treeSkinId`, with the same
provider pattern as `lib/settings/pantheon.tsx` (`sok.pantheonId`). The
control is a radio group in the Settings dialog
(`components/play/SettingsButton.tsx`), under Pantheon.

**Schema change: none.** `rooms` and `players` hold no settings today
and need none for this. A per-room skin, chosen by the host, would need
a `rooms.tree_skin text` column and a migration; it is not recommended
(Q2).

**Alignment with #410.** Whichever plan lands second aligns with the
first. If #410 provides a shared settings store for skins, the tree slot
uses it and the `sok.treeSkinId` key above is dropped in favour of its
key.

## Accessibility

- **Contrast.** The board meets these with every skin, checked by a unit
  test over every registered skin:
  - Resting path stroke against `tokens.ground`: at least 3:1 (WCAG 2.2
    SC 1.4.11, non-text contrast), computed with the stroke's opacity
    applied.
  - Node ring against `tokens.ground`: at least 3:1.
  - Hebrew labels are unaffected: they sit on the Sefirah disc, whose
    colour a skin cannot change.
  - Artwork layers cannot be checked by formula. Each art skin gets a
    manual check that no path, node, token or tooltip is hard to see
    over the artwork, at all three viewports.
- **Colour is not the only signal.** A legal move and a card-lit path
  already differ from a resting path by width and halo, not only hue. A
  skin may not change those.
- **Touch targets.** Unchanged by a skin: node radius 28 and path hit
  width 28, in viewBox units. On a 375-pixel-wide phone with the board
  at full width, a node is about 52 CSS pixels across and a path hit
  line about 26, above the 24-pixel minimum of WCAG 2.2 SC 2.5.8.
  Artwork layers take no pointer events.
- **Reduced motion.** A skin's one idle animation runs under
  `motion-safe:` only, per `docs/motion.md`. A reduced-motion player
  sees the static artwork.
- **Mobile.** Artwork layers follow the cost rules in `docs/motion.md`:
  no `filter: blur`, no animated filters on a board-sized layer. Budget:
  each layer at most 60 kB of SVG uncompressed, checked by a test. The
  artwork must read at 375 pixels wide: fine leaf detail belongs in the
  foreground layer's edges, not over the lattice.
- **Screen readers.** The artwork is `aria-hidden`. The figure's title
  and every node and path label stay as they are.

## Open questions

Each is the owner's to answer. The tickets below are written to the
recommendations; a different answer changes the ticket named.

| #   | Question                                                   | Options                                                                                                      | Recommendation                                                                                                   |
| --- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| Q1  | May a skin move the nodes?                                 | A: fixed layout. B: per-skin layout.                                                                         | A. `layout` stays reserved.                                                                                      |
| Q2  | Is the tree skin chosen per player or per room?            | Per player, local storage. Per room, host picks, `rooms.tree_skin` column.                                   | Per player. No schema change.                                                                                    |
| Q3  | Do the home Hero and the lobby silhouette follow the skin? | Board only. Board, Hero and lobby.                                                                           | Board only at first. Hero is the brand image, and a first-time visitor has chosen no skin.                       |
| Q4  | May a skin show its own captions on nodes?                 | None. Flavour captions written per skin.                                                                     | None. A caption beside a Sefirah reads as a correspondence, and `reference/correspondences.md` has none to give. |
| Q5  | Nordic skin: how much Norse content?                       | Ash tree and the named creatures from the Eddas. A plain ash, no creatures. Add runes or the nine worlds.    | Ash and the named creatures. No runes, no worlds on nodes.                                                       |
| Q6  | Should the nine worlds or runes ever map to the graph?     | Never. Later, as a sourced addition to `reference/correspondences.md`.                                       | Never, unless the owner writes the correspondence into `reference/` first.                                       |
| Q7  | African tree: which tree, which tradition?                 | Botanical baobab, no symbols. A named tradition (Akan adinkra, Yoruba iroko, other) with sources and review. | Botanical baobab, named "Baobab".                                                                                |
| Q8  | Who makes the artwork?                                     | Hand-authored SVG by an agent. Generated on the home server (#409) and traced to SVG. Commissioned.          | Hand-authored SVG for the oak; revisit when #409 lands.                                                          |
| Q9  | Which of the other proposed skins are wanted?              | Pomegranate, olive, constellation, banyan: any or none.                                                      | Constellation and pomegranate next; file tickets when the first three ship.                                      |

## Filed tickets

Five tickets, so no Epic. In dependency order. None carries
`agent-proposed`: the owner asked for them. Only tree-specific work is
filed here; the shared manifest and loader are #410's tickets.

| #    | Ticket                                                  | Needs                       |
| ---- | ------------------------------------------------------- | --------------------------- |
| #415 | Tree skin contract, registry and the classic skin       | Aligns with #410            |
| #416 | Choose a tree skin, stored per player                   | #415                        |
| #417 | Oak tree skin                                           | #415, #416                  |
| #418 | Nordic tree skin (Yggdrasil)                            | #417, and the owner's Q5    |
| #419 | Baobab tree skin (the African tree)                     | #417, and the owner's Q7    |

#415 and #416 change nothing a player can see: the default skin is
today's board, and the Settings control stays hidden until a second skin
is registered. #417 is the first visible change and adds the first three
skin baselines. #418 and #419 are blocked on the owner's answers and are
not to be started before them.

Not filed: per-skin layouts (Q1), a per-room skin (Q2), a skinned Hero
and lobby (Q3), and the other proposed skins (Q9). Each waits for the
owner's answer.

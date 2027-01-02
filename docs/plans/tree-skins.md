# Plan: skinnable tree

Ticket: #412. Status: plan, no game code changed. Companion plans: tarot
card skins (#410, `docs/plans/tarot-skins.md`) and pantheon image
generation (#409). The tarot plan decides the skin format that both
kinds share (its § Skin format), and this plan follows it. See
[Shared skin system](#shared-skin-system) for how the three line up.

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

| Component                                 | Where it shows                                                              | What it draws                                            |
| ----------------------------------------- | --------------------------------------------------------------------------- | -------------------------------------------------------- |
| `components/tree/TreeBoard.tsx`           | `/play` and `/rooms/[code]/play` (two mounts in `PlayScreen`), `/demo/tree` | The interactive board                                    |
| `components/home/Hero.tsx`                | `/`                                                                         | A decorative tree with halos and the Middle Pillar surge |
| `components/atmosphere/LobbyBackdrop.tsx` | Behind the lobby                                                            | A silhouette at 12% opacity                              |

`components/game/PlayScreen.tsx` also reads `NODE_RADIUS` and
`TREE_VIEW_W`: when a card is dropped on a node, it scales a set of
probe offsets to the on-screen SVG width to find the drop zone of a path
beside that node. Path geometry is not stored: each visible path is a
straight `<line>` from node centre to node centre. Only the invisible
hit line is trimmed by `NODE_RADIUS` at each end (`trimEndpoints`), and
the hit line of path 32 (Yesod to Malkuth) is not trimmed.

### Layers of `TreeBoard`

All inside one `<svg viewBox="0 0 400 620" role="figure">`, except the
overlay. The board paints no ground of its own: the background rect was
removed in #636, and the SVG sits on the page's `Substrate`, whose
colour is `void` (`#0b0a1f`).

1. **Starfield**: a fixed list of small circles in `VEIL`, decorative,
   `aria-hidden`.
2. **`data-layer="paths"`**: per path, a transparent hit line 28 units
   wide (`PATH_HIT_WIDTH`), which carries `data-drop-zone`, and the
   visible line. The resting stroke is `VEIL` (`#f8f8ff`) at 0.45
   opacity, 1.5 wide. A **card-lit** path (one whose card the player is
   considering) takes a gradient between its two Sefirot colours, 0.95
   opacity, 3.5 wide, over a gold halo (`#d4a017` at 0.45). A legal move
   has no mark of its own: that preview was removed on purpose. Each
   path group carries the `aria-label`.
3. **`data-layer="players"`**: player tokens below each node.
4. **`data-layer="nodes"`**: per Sefirah, a disc filled with
   `sefirah.color`, a `VEIL` ring, a shared radial "gleam" gradient, an
   inner ring, and the Hebrew name in `--font-hebrew`. The text colour
   comes from `contrastTextColour(sefirah.color)`.
5. **`data-layer="tree-overlay"`**: an HTML layer over the SVG with the
   breath halos (`shadow-glow-*` tokens), the per-node link or button,
   the hover glow and the tooltip. It exists only when the board is
   given game state, so `/demo/tree` has none.

### SVG, CSS and tokens

- **SVG presentation attributes** carry almost everything a skin would
  touch: fills, strokes, opacities, widths, gradients. The colours come
  from `data/sefirot.ts` (the ten Sefirah colours) and `data/colors.ts`
  (`GROUND` `#0e0a1f`, `VEIL` `#f8f8ff`, `TIFERET_GOLD`). The card-lit
  halo (`#d4a017`) and the four player token colours are literals in
  `TreeBoard.tsx`.
- **Tailwind tokens** (`tailwind.config.ts`) repeat the Sefirah colours
  as `kether` … `malkuth`, add the pillar accents, the `shadow-glow-*`
  scale, and the keyframes (`sefirah-clear-pulse`, `path-travel-pulse`,
  `breath`, `victory-glow`).
- **CSS** (`app/globals.css`) has one tree rule: the home-page path
  surge.
- **Motion and atmosphere** (`docs/motion.md`): the page background is
  the static `Substrate`; `Starfield` and `OrreryBackdrop` sit behind
  the content. Reduced motion suppresses every animation: each is
  authored under `motion-safe:`, carries `motion-reduce:animate-none`,
  or sits in a `prefers-reduced-motion` media query. The mobile cost rules forbid `filter: blur`, more than three layered
  box-shadows on one element, and animated filters on viewport-sized
  layers.

### What the baselines pin

- `e2e/visual-regression.spec.ts` compares every public route at three
  viewports (1280×800, 768×1024, 375×667) with `maxDiffPixels: 300`.
  The tree is in `home` (Hero), and in `demo-tree` and `play-mid-game`
  (TreeBoard). No baseline captures `LobbyBackdrop`.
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

- A ground behind the tree (the board paints none today) and whether
  the starfield shows.
- Artwork layers: a backdrop under the paths (trunk, boughs, roots,
  ground line) and a foreground over the paths and under the player
  tokens and nodes (leaves, fruit, mist).
- The resting path stroke: colour, opacity, width, line cap, dash.
- The colour and opacity of each disc's outer ring.

Not open yet: an ornament around each node and motion on the artwork.
Both fields are reserved (see [Skin format](#skin-format)).

### May a skin move the nodes?

| Option                                                                      | For                                                                                                                                             | Against                                                                                                                                                                                                                                  |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A. Fixed layout**: the artwork is drawn to pass through the ten positions | No change to hit lines, drop zones, tokens, tooltips, Hero or LobbyBackdrop. One set of layout tests. Players keep one mental map across skins. | The tree must suit a three-pillar lattice. Roots get little room: the viewBox ends 32 units below Malkuth's disc, and player tokens (up to six across) take y = 592 to 612 of that. Only the bottom corners are free.                    |
| **B. Per-skin layout**: a skin supplies its own ten positions               | A tree can take its natural shape.                                                                                                              | Every geometry consumer must read the skin. Each layout needs checks (inside the viewBox, no overlapping nodes, no path crossing a third node, tokens still visible: see #348). The pillars stop reading as pillars. Baselines multiply. |

**Recommendation: A for the first skins.** The three requested trees all
fit the lattice (see [Candidate skins](#candidate-skins)). The manifest
reserves a `layout` field that the tree skin registry rejects, so B can arrive later
without a format change. Paths stay straight lines for the same reason:
curved branches would need new hit and drop-zone geometry.

## Skin format

The shared envelope is decided in `docs/plans/tarot-skins.md` § Skin
format (#410), and it wins where the two plans differ. This plan
defines no second one. A tree skin is a typed manifest in the repo plus
its asset files:

- `TreeSkin` extends `SkinManifestBase` with `kind: 'tree'`. The base
  gives `id`, `name`, the optional `culturalNote`, `provenance` and
  `licence`. #422 creates it in `data/skins/types.ts`, so the first
  tree ticket (#415) needs #422.
- **Licence.** `licence.status` is one of `public-domain`, `cc0`,
  `cc-by` or `project-original`; nothing else ships. Hand-authored
  tree art is `project-original`. Generated tree art follows the tarot
  plan's rule for model-made art: `cc0` if the owner keeps the CC0
  waiver (question 7 of `docs/plans/pantheon-image-generation.md`, not
  yet answered), `project-original` if not. Either way it sets
  `provenance.generatorRecord`.
- **Cultural source note.** A skin that borrows from a tradition sets
  the envelope's `culturalNote`: the tradition it draws on and what it
  leaves out. The credits show it. The skin's `LICENSE.md` adds what
  the credits do not need: the sources consulted and a link to the
  owner's approval. A botanical skin sets no `culturalNote`.
- **Validation.** `validateTreeSkin(skin)` (#415) returns a list of
  problems. It runs `validateSkinEnvelope(skin, shipsAssets)` from #422
  (`data/skins/validate.ts`), with `shipsAssets` true when the skin
  sets a layer, then adds the tree problems: a reserved field that is
  set. It reads no files. A unit test runs it over every registered
  tree skin. `classic` sets no layer, so it ships no asset files and
  needs no `provenance.licenceFile`; every skin with a layer needs one.

The tree-specific fields:

| Field               | Type                                                       | Notes                                                                                                                                                                                                                  |
| ------------------- | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tokens.ground`     | colour, optional                                           | The board paints no ground today. `classic` leaves this unset. When a skin sets it, the board paints one rect of that colour behind everything else. Contrast checks fall back to `void` (`#0b0a1f`) when it is unset. |
| `tokens.path`       | `{ stroke, opacity, width, linecap, dash }`, each optional | Resting stroke only. The card-lit gradient and its gold halo stay. A skin adds no mark for a legal move.                                                                                                               |
| `tokens.nodeRing`   | `{ stroke, opacity }`, optional                            | The outer ring of each disc.                                                                                                                                                                                           |
| `starfield`         | boolean, optional                                          | Default `true`.                                                                                                                                                                                                        |
| `layers.backdrop`   | SVG asset, optional                                        | Drawn under the paths. ViewBox `0 0 400 620`. `aria-hidden`, no pointer events.                                                                                                                                        |
| `layers.foreground` | SVG asset, optional                                        | Drawn over the paths and under the player tokens and nodes. Same rules. Must keep clear of the node discs and the player tokens.                                                                                       |
| `nodeFrame`         | reserved                                                   | Rejected by the registry. No ticket renders it. An ornament outside the disc has little room: Yesod and Malkuth are 70 units apart, and tokens start 32 units from a node's centre.                                    |
| `motion`            | reserved                                                   | Rejected by the registry. No ticket renders it. Skin artwork is static for now.                                                                                                                                        |
| `layout`            | reserved                                                   | Rejected by the registry until option B is decided.                                                                                                                                                                    |

Rules:

- **Assets are vector SVG.** A layer is drawn through an SVG `<image>`,
  and an SVG drawn that way cannot fetch other files. A layer holds no
  raster texture: the SVG check below refuses `<image>` and every
  `href` other than `#id`, `data:` URIs included.
- **The ground is one flat, dark colour.** The contrast rules in
  [Accessibility](#accessibility) need a dark `tokens.ground`.
  Lighter scenery (a horizon, a sky) belongs in the backdrop layer,
  clear of the paths.
- **Location.** As the envelope rules: the manifest is
  `data/skins/tree/<id>.ts`, registered in `data/skins/tree/index.ts`;
  the shipped layers are in `public/skins/tree/<id>/`; `LICENSE.md`
  (the manifest's `provenance.licenceFile`) and `SHA1SUMS` are in
  `assets/skins/tree/<id>/`, with any source file that differs from the
  shipped one. `SHA1SUMS` lists the shipped layer files, and the skin's
  asset test compares each file with it. A generated skin has its
  `generatorRecord` and no `SHA1SUMS`, as in the tarot plan.
- **Layer files follow the tarot plan's SVG rules**, because they load
  the same way: no `<text>`, no scripts, no reference that leaves the
  file. #425 adds a check for card skins (`checkSkinSvg`); the tree
  skins' asset test (#417) runs it over every layer, so #417 needs #425.
- **No labels.** A skin carries no node names or captions. See
  [Open questions](#open-questions) Q4.
- **Fallback.** Every tree-specific field is optional and falls back to the `classic`
  skin, which is today's look expressed in this format. An unknown skin
  id resolves to `classic`, as an unknown pantheon id resolves to
  Greco-Roman in `lib/settings/pantheon.tsx`.
- **No new tokens in `tailwind.config.ts` per skin.** Skin colours are
  data, applied as SVG attributes.

## Candidate skins

The node placement is the same for every skin under the fixed layout.
It is a statement about where the artwork goes, not about what a
Sefirah means in another tradition:

| Position                | Nodes           | Part of the tree          |
| ----------------------- | --------------- | ------------------------- |
| y = 560, centre         | Malkuth         | Root flare at ground line |
| y = 490, centre         | Yesod           | Base of the trunk         |
| y = 430, left and right | Hod, Netzach    | Lowest boughs             |
| y = 340, centre         | Tiferet         | Main fork of the trunk    |
| y = 280, left and right | Gevurah, Chesed | Main boughs               |
| y = 150, left and right | Binah, Chokmah  | Upper crown               |
| y = 60, centre          | Kether          | Top of the crown          |

`reference/correspondences.md` maps Sefirot to planets, colours, body,
stats and Shell keywords, and letters and arcana to paths. It maps
neither Sefirot nor paths to Norse or African cosmology. Every skin
below therefore keeps the Sefirot as they are and claims no equivalence.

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
- **Node placement**: as the table. The viewBox ends 32 units below
  Malkuth's disc, and player tokens take most of that strip, so the
  three roots are short and fan out to the sides. The well and the
  serpent sit in the bottom corners, clear of Malkuth's token area.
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
  royal symbols. Its `name` is "Baobab".
- **Visual idea**: the swollen, bottle-shaped trunk, a sparse crown of
  thick, root-like branches, bare in the dry season, on a deep violet
  dusk ground. Ochre appears only in the backdrop's horizon, clear of
  the paths. Hanging fruit pods in the foreground layer.
- **Node placement**: as the table. The trunk is widest between Yesod
  and Tiferet, so it fills the centre column. A baobab has no low
  limbs, so the artwork adds two near-horizontal ones for Hod and
  Netzach.
- **If the owner wants a named tradition instead**, each candidate needs
  a cited source and, ideally, a reader from that tradition before any
  art is made. Candidates to research, none of them verified here: the
  Akan adinkra symbols of Ghana, and the iroko in Yoruba tradition. No
  symbol from either is mapped to a Sefirah.

### Others worth proposing

| Skin              | Visual idea                                                                                           | Tradition and flag                                                                                                                |
| ----------------- | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| **Pomegranate**   | An orchard tree with the ten nodes as ripe fruit.                                                     | Jewish Kabbalah: Cordovero's _Pardes Rimonim_ ("Orchard of Pomegranates"). Jewish Kabbalah is living; owner's decision, low risk. |
| **Olive**         | A gnarled, twisted trunk, silver-green leaves.                                                        | Botanical. None borrowed.                                                                                                         |
| **Constellation** | No trunk: the lattice as a star chart with fine ruled lines, reusing `data/zodiac-constellations.ts`. | None borrowed beyond what the game already uses.                                                                                  |
| **Banyan**        | Aerial roots dropping from the boughs.                                                                | Sacred in living Hindu and Buddhist practice. Not recommended without the owner's explicit choice and a source review.            |

## Shared skin system

**One mechanism or two?** One mechanism, two registries (#410): a card
skin and a tree skin share the envelope and are two independent
choices. There are no packs in v1: a Nordic tree and a matching deck
are two skins with related names, and a player can pair an oak tree
with Marseille cards. The
pantheon setting stays separate: it changes avatars and their text, not
the board or the cards.
Generated art (#409) arrives as assets inside a skin.

**Selection: per player.** A skin is cosmetic and changes no game state,
so each player picks their own, as they pick a pantheon today.

**Storage: local.** `localStorage` key `sok.treeSkinId`, with a
provider modelled on `lib/settings/pantheon.tsx` (`sok.pantheonId`): a
context, a no-op stub when no provider is mounted, an unknown stored id
kept in storage and resolved to `classic`. It differs from the pantheon
provider in one way, as the card skin provider does (tarot plan
§ Selection and persistence): it does not read `localStorage` in
`useState`'s initializer. It starts from `classic` on server and client
alike and reads the stored id in an effect after mount, because React
does not patch a mismatched attribute during hydration and a
server-rendered board would keep the `classic` layers and strokes. A
player with another skin sees `classic` for the first paint, then their
own. The control is a radio group in the Settings dialog
(`components/play/SettingsButton.tsx`), under Pantheon. `PlayScreen`
renders that button only on a non-mobile layout, so a player on a phone
has no Settings control during a game today. #416 does not add one.

**Schema change: none.** `rooms` and `players` hold no settings today
and need none for this. A per-room skin, chosen by the host, would need
a `rooms.tree_skin text` column and a migration; it is not recommended
(Q2).

**Credits.** `/about` lists every registered skin from its registry.
#426 adds the card art section; #417 adds the tree art section, so
#417, #418 and #419 each change the three `about` baselines.

**Alignment with #410.** The tarot plan names the same key
(`sok.treeSkinId`), the same `?skin=<id>` demo parameter and the same
fallback. #422 gives the envelope type and `validateSkinEnvelope`,
#425 the SVG check, #426 the card art credits that the tree art
credits sit beside. Its tickets are #422 to #426.

## Accessibility

- **Contrast.** The board meets these with every skin, checked by a unit
  test over every registered skin:
  - Resting path stroke against the ground: at least 3:1 (WCAG 2.2
    SC 1.4.11, non-text contrast), computed with the stroke's opacity
    applied. The ground is `tokens.ground`, or `void` (`#0b0a1f`) when
    the skin sets none.
  - Node ring against the ground: at least 3:1.
  - The card-lit path must stay visible on the skin's ground. Its
    gradient may end in Binah's `#1a1a1a`, which is close to any dark
    ground, so the check is on its gold halo (`#d4a017` at 0.45
    opacity) against the ground: at least 2:1. Today's board is 2.46:1
    on `void`. A floor at today's value would reject even pure black
    (2.42:1).
  - Hebrew labels are unaffected: they sit on the Sefirah disc, whose
    colour a skin cannot change.
  - Artwork layers cannot be checked by formula. Each art skin gets a
    manual check that no path, node, token or tooltip is hard to see
    over the artwork, at all three viewports.
- **Colour is not the only signal.** A card-lit path already differs
  from a resting path by width and halo, not only hue. A skin may not
  change those. A legal move is deliberately unmarked, and a skin adds
  no mark for it.
- **Touch targets.** Unchanged by a skin. On a 375-pixel-wide phone the
  board is at most 343 CSS pixels wide (the page has `p-4` padding). A
  node's target is the overlay button, 48 CSS pixels square
  (`h-12 w-12`). A path hit line, 28 viewBox units wide, is then about
  24 CSS pixels: exactly the minimum of WCAG 2.2 SC 2.5.8, and about 20
  on a 320-pixel screen. That is today's board, and a skin must not
  narrow it. Artwork layers take no pointer events.
- **Reduced motion.** Skin artwork is static: `motion` is reserved. The
  board's own animations keep their reduced-motion rules. If `motion`
  is opened later, it runs under `motion-safe:` only, per
  `docs/motion.md`.
- **Mobile.** Artwork layers follow the cost rules in `docs/motion.md`:
  no `filter: blur`, no animated filters on a board-sized layer. Budget:
  each layer at most 60 kB of SVG uncompressed, checked by a test. The
  artwork must read at 375 pixels wide: fine leaf detail belongs in the
  foreground layer's edges, not over the lattice.
- **Screen readers.** The artwork is `aria-hidden`. The figure's title
  and every node and path label stay as they are.

## Open questions

Each is the owner's to answer. The tickets below are written to the
recommendations; a different answer changes the ticket in the Affects
column.

| #   | Question                                                   | Options                                                                                                            | Recommendation                                                                                                                 | Affects     |
| --- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ | ----------- |
| Q1  | May a skin move the nodes?                                 | A: fixed layout. B: per-skin layout.                                                                               | A. `layout` stays reserved.                                                                                                    | #415        |
| Q2  | Is the tree skin chosen per player or per room?            | Per player, local storage. Per room, host picks, `rooms.tree_skin` column.                                         | Per player. No schema change.                                                                                                  | #416        |
| Q3  | Do the home Hero and the lobby silhouette follow the skin? | Board only. Board, Hero and lobby.                                                                                 | Board only at first. Hero is the brand image, and a first-time visitor has chosen no skin.                                     | New ticket  |
| Q4  | May a skin show its own captions on nodes?                 | None. Flavour captions written per skin.                                                                           | None. A caption beside a Sefirah reads as a correspondence, and `reference/correspondences.md` has none for another tradition. | #415        |
| Q5  | Nordic skin: how much Norse content?                       | Ash tree and the named creatures from the Eddas. A plain ash, no creatures. Add runes or the nine worlds.          | Ash and the named creatures. No runes, no worlds on nodes.                                                                     | #418        |
| Q6  | Should the nine worlds or runes ever map to the graph?     | Never. Later, as a sourced addition to `reference/correspondences.md`.                                             | Never, unless the owner writes the correspondence into `reference/` first.                                                     | #418        |
| Q7  | African tree: which tree, which tradition?                 | Botanical baobab, no symbols. A named tradition (Akan adinkra, Yoruba iroko, other) with sources and review.       | Botanical baobab, named "Baobab".                                                                                              | #419        |
| Q8  | Who makes the artwork?                                     | Hand-authored SVG by an agent. Generated on the home server (pantheon plan, #409) and traced to SVG. Commissioned. | Hand-authored SVG for the oak; revisit once a generation pipeline exists (#409 planned one and built none).                    | #417–#419   |
| Q9  | Which of the other proposed skins are wanted?              | Pomegranate, olive, constellation, banyan: any or none.                                                            | Constellation and pomegranate next; file tickets when the first three ship.                                                    | New tickets |

## Filed tickets

Five tickets, so no Epic. In dependency order. None carries
`agent-proposed`: the owner asked for them. Only tree-specific work is
filed here; the shared envelope and the card skins are #410's tickets
(#422 to #426).

| #    | Ticket                                            | Needs                    |
| ---- | ------------------------------------------------- | ------------------------ |
| #415 | Tree skin contract, registry and the classic skin | #422                     |
| #416 | Choose a tree skin, stored per player             | #415                     |
| #417 | Oak tree skin                                     | #415, #416, #425, #426   |
| #418 | Nordic tree skin (Yggdrasil)                      | #417, and the owner's Q5 |
| #419 | Baobab tree skin (the African tree)               | #417, and the owner's Q7 |

#415 and #416 change nothing a player can see: the default skin is
today's board, and the Settings control stays hidden until a second skin
is registered. #417 is the first visible change and adds the first three
skin baselines and the tree art credits on `/about`. #418 and #419 are blocked on the owner's answers and are
not to be started before them.

Not filed: per-skin layouts (Q1), a per-room skin (Q2), a skinned Hero
and lobby (Q3), and the other proposed skins (Q9). Each waits for the
owner's answer.

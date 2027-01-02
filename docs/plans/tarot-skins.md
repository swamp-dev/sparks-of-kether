# Plan: skinnable tarot cards

Ticket: #410. Status: plan only. No game code or deck asset changes with
this document. The implementation tickets are listed under
[Filed tickets](#filed-tickets).

**Owner:** the decisions this plan needs from you are in
[Open questions](#open-questions). Q1 blocks #424 and any further historical
deck; no other filed ticket is blocked.

The owner's request (orchestrator pane, 2027-01-02): "the tarot cards
are skinnable too, from custom svgs we will generate to the marseille
and any other popular tarots that are in the public domain."

This document also decides the **skin format shared with the tree
skins** (#412). The tree plan aligns with § Skin format here.

## Current rendering

**One component draws every card face.** `components/cards/ArcanumCard.tsx`
renders an inline SVG with a 200×320 viewBox (5:8 portrait) in three
zones:

| Zone   | y range | Content                                                       | Source                        |
| ------ | ------- | ------------------------------------------------------------- | ----------------------------- |
| Letter | 0–88    | Hebrew letter, radial accent glow                             | `data/letters.ts`, game data  |
| Art    | 88–230  | Card image in a 180×142 window, dark duotone filter, 12% tint | the only part a skin replaces |
| Footer | 230–320 | Card name, attribution label, accent band                     | `data/arcana.ts`, game data   |

The accent colour comes from `attributionColor(arcanum.attribution)`
(`data/attribution-colors.ts`); ground and text colours from
`data/colors.ts` (`GROUND`, `VEIL`).

**The art zone shows a slice, not the whole card.** The image is scaled
to the zone's width (180 units), its height is assumed to be
180 × 1.74 = 313 units, it is shifted up 10 units to hide the scan's top
border and numeral, and `preserveAspectRatio="xMidYMin slice"` plus a
clip rect show the next 142 units. The window is therefore a band 45% of
the scan's height, starting 3% below its top edge. The 1.74 aspect and
the 10-unit crop are constants in the component, tuned to the Pam-A
scans.

**The lookup is one map.** `components/cards/rw-image-map.ts` maps
arcanum number 0–21 to a filename; the component prefixes
`/rider-waite-cards/`. The numbers are the game's (`data/arcana.ts`):
Strength is 8 and Justice is 11, the Waite-Smith order.

**Assets.**

- `public/rider-waite-cards/NN-name.webp`: 22 files, 400 px wide,
  45–85 KB each, 1.6 MB in total. These ship.
- `assets/rider-waite-cards/NN-name.jpg`: the 22 unmodified Wikimedia
  Commons downloads (about 1100×1920), plus `LICENSE.md` with the
  provenance, the licence basis, a per-file SHA-1 table and the ffmpeg
  recipe that derives the WebPs (#372).

**Call sites.** Six files render `<ArcanumCard>`:
`components/hand/Hand.tsx`, `components/game/DiscardPile.tsx`,
`components/game/DiscardBrowseOverlay.tsx`,
`components/codex/ArcanumDetail.tsx`,
`components/setup/sign-picker/SignStage.tsx`, `app/demo/cards/page.tsx`.
Each passes a card (`number` or `arcanum`) and a `className`. None
passes anything about the art, so a skin can reach every card without a
change at a call site.

**Server and client.** `ArcanumCard.tsx` has no `'use client'`
directive. Client components import it (`DiscardPile`,
`DiscardBrowseOverlay`, `SignStage`) and so do server-rendered pages
(`app/demo/cards`, and `app/arcana/[id]` through `ArcanumDetail`).

**The card back** is `components/hand/CardBack.tsx`: a drawn SVG, no
image file, same 200×320 footprint.

**Not in use for the face:** `components/cards/glyphs.tsx` and
`glyph-mapping.ts` hold an earlier drawn-glyph vocabulary. `ArcanumCard`
does not import them. The intro text of `app/demo/cards/page.tsx` still
describes that glyph deck; #424 corrects it when it touches the page.

**Loading.** Each card is a plain SVG `<image href>`. There is no
preload, no `next/image` and no cache header of the project's own; the
browser fetches a card's file when the card first renders.

**What the visual-regression baselines pin.**
`e2e/visual-regression.spec.ts` compares a full-page screenshot of each
route at three viewports (desktop, tablet, mobile) against committed
PNGs, with `maxDiffPixels: 300`. It runs only in the Playwright
container (`pnpm e2e:ci`). Routes that render `ArcanumCard` include
`/demo/cards` (all 22), `/demo/hand`, `/arcana/13` and the mid-game
`/play?seed=1492`. Any change to the default art, its crop or its filter
changes those baselines.

## Skin format

### Shared envelope (cards and tree)

One mechanism, two registries. A skin is a **typed manifest in the
repo** plus its asset files. It is not fetched JSON and not
user-uploaded: a skin is reviewed code, so its licence fields are
reviewed with it.

```ts
// data/skins/types.ts
interface SkinManifestBase {
  id: string; // kebab-case, unique within its kind
  kind: 'cards' | 'tree';
  name: string; // shown in the picker and the credits
  culturalNote?: string; // the tradition a skin draws on and what it leaves out; shown in the credits
  provenance: {
    maker: string; // 'Pamela Colman Smith', 'Jean Dodal', 'Sparks of Kether'
    date: string; // '1909', '1701-1715', '2027'
    edition?: string; // the printing or scan: '1910 "Pam-A" printing'
    holder?: string; // holding institution
    holderTerms?: string; // a condition the holder sets apart from copyright (Q1)
    sourceUrl?: string; // where the files came from
    creditLine?: string; // shown verbatim when the source asks for one
    generatorRecord?: string; // repo path of the model and prompt record, for generated art (#409)
    licenceFile?: string; // repo path of the LICENSE.md with the per-file table; required when the skin ships asset files
  };
  licence: {
    status: 'public-domain' | 'cc0' | 'cc-by' | 'project-original';
    basis: string; // one sentence: why this status holds
    evidence: string[]; // URLs; at least one, except for 'project-original'
  };
}
```

The manifest describes the skin as a whole. Per-file provenance (file
page, dimensions, hash) lives in the `licenceFile`, not in the manifest.
There is no `version` field: a skin is code in the repo, and git history
is its version.

`validateSkinEnvelope` is the check both kinds share: the id, the
licence evidence, and a `licenceFile` when the skin ships asset files.

```ts
// data/skins/validate.ts
function validateSkinEnvelope(skin: SkinManifestBase, shipsAssets: boolean): string[]; // problems; empty when valid
```

It takes the envelope type, so a `CardSkin` and a `TreeSkin` both pass
as they are. It reads no files, so it is safe to import anywhere; for
the same reason it cannot see whether a skin ships asset files, and the
caller says so in `shipsAssets`. Each kind's own validator works that
out from its manifest: for a card skin, `cards` has at least one entry.
A skin made only of colour tokens (the tree's `classic` skin, #415)
passes `false` and needs no `licenceFile`.

Rules that hold for both kinds:

| Topic          | Rule                                                                                                                   |
| -------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Manifests      | `data/skins/<kind>/<id>.ts`, registered in `data/skins/<kind>/index.ts`                                                |
| Shipped assets | `public/skins/<kind>/<id>/`                                                                                            |
| Source assets  | a scanned skin: `assets/skins/<kind>/<id>/` with `LICENSE.md` and `SHA1SUMS`; generated art: see below                 |
| Fallback       | every missing piece falls back to that kind's default skin; an unknown id resolves to the default                      |
| Validation | `validateSkinEnvelope` (`data/skins/validate.ts`, #422) checks every skin of either kind; a unit test runs it; a skin with no licence evidence fails CI (`project-original` excepted) |
| Setting        | one `localStorage` key per kind: `sok.cardSkinId`, `sok.treeSkinId`                                                    |
| Demo URL       | the kind's demo route takes `?skin=<id>`                                                                               |
| Credits        | `/about` lists every registered skin from the registry                                                                 |
| Accepted       | `status` values are the whole list: no art under a non-commercial or no-derivatives licence, and none of unknown source |

**A holder's condition is not a licence status.** The BnF sets a
condition on commercial reuse of its scans of public-domain cards
(§ Deck survey). Such a deck has `status: 'public-domain'` and a
`holderTerms` entry. The "Accepted" rule above does not settle whether
it ships: that is Q1, and no such skin is registered before the owner
answers.

**Generated art** (the pantheon image plan, #409) keeps its full-size
originals out of git. Its record is #409's manifest, with a SHA-256 per
accepted image; the skin's `generatorRecord` points at it and no
`SHA1SUMS` file is needed. A generated raster deck ships as
`format: 'webp'`.

Two independent choices, not packs: a player may pair an oak tree with
Marseille cards. One manifest fills one kind. A themed pair (a Nordic
tree and a matching deck) is two skins with related names. A "pack" that
sets both at once can be added later as a list of two ids; it needs no
format change.

The existing Waite-Smith files stay where they are: the default card
skin points at `public/rider-waite-cards/` through `basePath`, and its
sources stay in `assets/rider-waite-cards/`, whose `LICENSE.md` already
holds the SHA-1 table (so no `SHA1SUMS` is added there). Moving them
buys nothing.

**For #412.** Where the tree plan or a tree ticket differs from this
section, this section wins on three points:

- **Paths.** Tree manifests live in `data/skins/tree/`, tree assets in
  `public/skins/tree/<id>/`.
- **Packs.** One manifest fills one kind; there are no packs in v1.
- **Envelope.** `TreeSkin` extends `SkinManifestBase`, which #422
  creates in `data/skins/types.ts`. The field is `name`, as #417 and
  #419 already use it.

The tree-specific fields (tokens, layers) are the tree plan's to define.
The tree credits on `/about` and the tree settings store
(`sok.treeSkinId`; #416 builds its own provider) belong to #412's
tickets, not to the tickets filed here.

### Card skin

```ts
interface CardSkin extends SkinManifestBase {
  kind: 'cards';
  basePath: string; // '/rider-waite-cards', '/skins/cards/marseille-dodal'
  format: 'webp' | 'svg';
  cards: Partial<Record<number, string>>; // game arcanum number 0..21 -> filename
  art: {
    aspect: number; // image height / width; 1.74 for the Pam-A scans
    cropTop: number; // viewBox units hidden above the art zone; 10 today
    treatment: 'void' | 'natural'; // 'void' = today's dark duotone filter
    tint: boolean; // today's 12% accent overlay
  };
  cardArt?: Partial<Record<number, { cropTop?: number }>>; // per-card override
}
```

| Field                                                       | Required | Notes                                                               |
| ----------------------------------------------------------- | -------- | ------------------------------------------------------------------- |
| envelope fields | as typed | a `?` in `SkinManifestBase` marks an optional field |
| `basePath`, `format`, `art`                                 | yes      |                                                                     |
| `cards`                                                     | yes      | may be partial; a missing card comes from the default skin          |
| `cardArt`                                                   | no       | for a card whose figure sits lower or higher than the deck's others |
| `provenance.creditLine`, `edition`, `holder`, `holderTerms` | no       | a scanned deck is expected to set them                              |

**22 cards, not 78.** The game uses the 22 major arcana only
(`data/arcana.ts`). A skin ships 22 files. A deck's minors stay out of
the repo.

**Cards are keyed by identity.** The key is the game's arcanum number.
A Marseille deck prints Justice as VIII and Strength as XI; the skin
maps La Force to 8 and La Justice to 11. A test pins this for each
Marseille-order skin.

**A skin replaces art only.** The Hebrew letter, the card name, the
attribution and the accent colour are game data and stay. A skin cannot
rename The Magician to Le Bateleur.

**A fallback card is drawn the default skin's way.** When a skin lacks a
card, the file comes from the default skin, and so do that card's
`aspect`, `cropTop`, `treatment` and `tint`: the default art under
another deck's crop would be cut in the wrong place.

**The registry ships to the browser; the validator does not.** The
registry (`data/skins/cards/index.ts`) is imported by the card
component. `validateCardSkin(skin, assetRoot)` runs the envelope check,
then checks that each listed file exists, so it reads the filesystem: it
lives in `data/skins/cards/validate.ts`, is imported only by tests, and takes the asset root as a parameter so a
test can point it at a fixture folder.

**The card back is not part of a card skin in v1.** It is a drawn SVG
with no deck-specific art. See Q5.

### Custom SVG skins and how they differ from scans

|              | Scanned deck                                 | Custom SVG deck                                                        |
| ------------ | -------------------------------------------- | ---------------------------------------------------------------------- |
| Files        | WebP, 400 px wide, derived from kept JPEGs   | SVG, kept as authored                                                  |
| Aspect       | the deck's own (1.62–1.84 in the survey)     | drawn to the art zone, 180×142: `aspect: 142 / 180` and `cropTop: 0`   |
| Text         | printed titles, cropped out where possible   | none: no `<text>` in the file                                          |
| Treatment    | `void` (the duotone hides scan colour casts) | `natural`, drawn in the game's palette                                 |
| Sefirah tint | `tint: true`, as today                       | `tint: true` gives per-card accent for free                            |
| Provenance | source, edition, SHA-1 table | `project-original` when drawn by hand; see below when a model made the art |

An SVG skin file is loaded through the card's `<image>` element, the
same as a WebP. That has three consequences, and they are the rules:

1. **No text.** Web fonts do not load inside an `<image>`, so text would
   render in a fallback face. The card already prints the name.
2. **No CSS variables from the page.** An `<image>` is isolated from the
   page's styles, so a file cannot read the Sefirah colour tokens.
   Theming comes from outside the file: the accent border and the
   `tint` overlay, which already use the card's attribution colour. A
   deck that wants the game's colours bakes the hex values from
   `data/colors.ts` into its paths.
3. **No scripts, no external references.** The file must be
   self-contained and must declare a `viewBox`. A unit-tested check
   (`checkSkinSvg`, #425) parses the file as XML and accepts only listed
   elements and attributes. It refuses a missing `viewBox`, `<script>`,
   `<foreignObject>`, `<text>`, `<image>`, event attributes, a DOCTYPE,
   a processing instruction, and any `href` or `url()` that leaves the
   file. In CSS it also refuses a backslash escape, every at-rule but
   `@media` and `@supports` (so `@import` and `@font-face`), and an
   element inside `<style>`. The allow-lists are in
   `lib/skins/svg-check.ts`; an attribute a real deck needs is added
   there.

Inline React SVG components, which could read CSS variables, are
rejected for v1: they put 22 drawings per skin into the JS bundle and
make a skin code instead of data.

**#409 is closed and made no art.** It was a plan
(`docs/plans/pantheon-image-generation.md`, merged in #421). A
pantheon-themed deck is its proposed ticket 7, which is not filed. That
deck would be generated raster art, so it would arrive as a
`format: 'webp'` skin, not as SVG.

**Licence status of model-made art.** The pantheon plan's question 7
asks whether generated images keep the CC0 waiver that
`assets/portraits/LICENSE.md` uses; it recommends yes and is not yet
answered. A generated skin, raster or SVG, takes `status: 'cc0'` if the
owner keeps the waiver and `'project-original'` if not, and sets
`generatorRecord` either way.

## Deck survey

**Method and its limits.** A research subagent fetched the pages cited
below on 2027-01-02. Licence tags and pixel sizes come from the
Wikimedia Commons API; card counts come from Bibliothèque nationale de
France (BnF) catalogue notices. **It did not open the images.** The
Commons files are numbered views with no card name in their
descriptions, so "78 cards" rests on the catalogue, and no statement
below about what a card shows has been checked by eye. Gallica, the
British Museum, the Morgan Library, Yale and EUR-Lex refused automated
fetches; nothing in this survey rests on their terms pages. **A ticket
that adds a deck re-verifies its own source, per file, before download**
(#424 does).

**Public-domain rules applied.**

- United States: works published in 1931 or earlier are in the public
  domain as of 1 January 2027. Source:
  <https://cspd.law.duke.edu/publicdomainday/2027/> ("On January 1,
  2027, thousands of copyrighted works from 1931 enter the US public
  domain").
- Life + 70 jurisdictions (EU, UK): the term runs from the maker's
  death.
- Scans: a faithful photograph of a public-domain 2D work gains no new
  US copyright (_Bridgeman v. Corel_; quoted at
  <https://commons.wikimedia.org/wiki/Commons:When_to_use_the_PD-Art_tag>,
  which also warns that England and Wales, Spain, the Nordic countries
  and Taiwan may differ). The EU position rests on Directive 2019/790
  art. 14; its primary text was not fetched.

**One contractual caveat covers every BnF deck.** The BnF's reuse page
(<https://www.bnf.fr/fr/faire-une-utilisation-commerciale-dune-reproduction>)
says non-commercial use is free "sous réserve de la mention de source :
BnF ou Bibliothèque nationale de France", and that commercial uses "sont
soumises à autorisation et au paiement d'une redevance". That is a
condition the library sets, not a copyright claim, and the Commons
mirrors carry public-domain tags. Whether it matters for this repo is
Q1.

### Included

| Deck | Maker, place, date | Source and scan | Evidence for public domain | Fit |
| ---- | ------------------ | --------------- | -------------------------- | --- |
| Waite-Smith (shipped) | Pamela Colman Smith and A. E. Waite; Rider, London, 1909; 1910 "Pam-A" printing | Commons set "Rider-Waite-Smith tarot deck (TaionWC)", about 1100×1920; per-file table in `assets/rider-waite-cards/LICENSE.md`. Not a BnF scan | Published 1909 (US). Smith died 1951, so life + 70 ended with 2021. Commons tags `PD-old-80-expired`, `CC-PD-Mark`. <https://en.wikipedia.org/wiki/Rider%E2%80%93Waite_Tarot> | Native. "RIDER-WAITE" is a live US trademark of U.S. Games Systems (<https://tsdr.uspto.gov/statusview/sn90464140>): the skin is named Waite-Smith |
| Tarot de Marseille, Dodal | Jean Dodal, Lyon, 1701–1715 | BnF, Gallica ark `btv1b10537343h`; Commons category, 156 files, 1622×2957: <https://commons.wikimedia.org/wiki/Category:Jeu_de_tarot_de_Marseille_destin%C3%A9_%C3%A0_l%27exportation_-_jeu_de_cartes,_estampe_-_btv1b10537343h>. Notice: <https://catalogue.bnf.fr/ark:/12148/cb40918567t> ("1 jeu de 78 cartes", "[entre 1701 et 1715]") | Printed over 300 years ago. Commons tags `PD-France`, `PD-US-expired`, `PD-old-assumed`. Public domain on age in the US and under life + 70 | A Marseille-pattern deck, so 22 trumps in Marseille order are expected; trumps not checked (#424 checks). **First historical skin (#424)** |
| Oswald Wirth, 1889 | Oswald Wirth (1860–1943), Paris, 1889 | BnF, Gallica ark `btv1b105110785`, 2027×3433; Commons category, 44 files: <https://commons.wikimedia.org/wiki/Category:Jeu_de_tarot_kabbalistique_dit_%22des_imagiers_du_Moyen-Age%22_-_jeu_de_cartes,_estampe_-_Oswald_Wirth_-_btv1b105110785>. A per-card set is at <https://commons.wikimedia.org/wiki/Category:Oswald_Wirth_tarot_deck> (909×1536). Notice: <https://catalogue.bnf.fr/ark:/12148/cb409175787> ("22 cartes", "les 21 atouts et du Fou") | Published 1889 (US). Wirth died 1943 (the same notice: "Wirth, Oswald (1860-1943)"), so life + 70 ended with 2013. Commons tags `PD-old-auto-expired`, `PD-US-expired`, `PD-France` | Exactly 22 majors, which is what the game uses. Only the 1889 deck: later Wirth editions were not checked |

### Included with a caveat to clear first

| Deck | Maker, place, date | Source and scan | Evidence for public domain | Caveat |
| ---- | ------------------ | --------------- | -------------------------- | ------ |
| Tarot de Marseille, Noblet | Jean Noblet, Paris, about 1650–1659 | BnF, Gallica ark `btv1b105109641`; Commons category, 154 files, 1387×2241: <https://commons.wikimedia.org/wiki/Category:Jeu_de_tarot_%C3%A0_enseignes_italiennes_dit_%22tarot_Noblet%22_-_jeu_de_cartes,_estampe_-_btv1b105109641>. Notice: <https://catalogue.bnf.fr/ark:/12148/cb43634904c> ("1 jeu de 78 cartes") | About 370 years old. Commons tags `PD-old-assumed`, `PD-US-expired`, `PD-France` | 154 views is two short of 78 fronts and backs: completeness not verified, trumps not checked. Small cards (9.2 × 5.7 cm) |
| Tarot de Marseille, Conver | Nicolas Conver, Marseille, plates dated 1760; BnF printing 1809–1833 | BnF, Gallica ark `btv1b10520316w`; Commons category, 132 files, 1575×2890: <https://commons.wikimedia.org/wiki/Category:Jeu_de_tarot_%C3%A0_enseignes_italiennes_de_Marseille,_dit_%22tarot_Conver%22_-_jeu_de_cartes,_estampe_-_btv1b10520316w>. Notice: <https://catalogue.bnf.fr/ark:/12148/cb43706229t> | Printing about 200 years old. Commons tags `PD-France`, `PD-old-auto-expired` | 132 views for 78 cards: completeness not shown. Do **not** use <https://commons.wikimedia.org/wiki/Category:Tarot_de_Marseille_-_Nicolas_Conver_1760>: those files are a 2020 reprint tagged `cc-by-sa-4.0` |
| Viéville | Jacques Viéville, Paris, about 1650 | BnF, Gallica ark `btv1b10510963k`; Commons category, 156 files, 1706×3026: <https://commons.wikimedia.org/wiki/Category:Jeu_de_tarot_%C3%A0_enseignes_italiennes_dit_%22tarot_Vi%C3%A9ville%22_-_jeu_de_cartes,_estampe_-_btv1b10510963k>. Notice: <https://catalogue.bnf.fr/ark:/12148/cb435729098> | About 375 years old. Commons tag `PD-US-expired` only | Different trump order and some different designs: each trump must be matched by hand, and trump labels were not verified |

### Excluded

| Deck | Reason |
| ---- | ------ |
| Thoth (Crowley, Harris) | In copyright. Frieda Harris died 1962 (<https://en.wikipedia.org/wiki/Lady_Frieda_Harris>), so life + 70 runs to the end of 2032; first printed 1968, after the US cutoff (<https://en.wikipedia.org/wiki/Thoth_Tarot>) |
| U.S. Games 1971 Waite recolour and its variants | Copyright claimed in the new colouring (`assets/rider-waite-cards/LICENSE.md`) |
| Modern Marseille restorations (Grimaud/Marteau 1930, Camoin-Jodorowsky 1997, Flornoy, the 2020 Conver reprint) | 20th and 21st century derivative works; the CBD Tarot is non-commercial (`assets/rider-waite-cards/LICENSE.md`). The 2020 Conver reprint is the Commons category <https://commons.wikimedia.org/wiki/Category:Tarot_de_Marseille_-_Nicolas_Conver_1760>, tagged `cc-by-sa-4.0` |
| Della Rocca pattern (soprafino family), Armanino, Genoa, about 1887 | Life + 70 not shown: the artist's death date is not established. Published about 1887, so public domain in the US only. BnF, Gallica ark `btv1b10539491r`; Commons category (156 files, tags `PD-France`, `PD-US-expired`, `PD-old-assumed`): <https://commons.wikimedia.org/wiki/Category:Jeu_de_tarot_au_portait_du_Pi%C3%A9mont_dit_%22Della_Rocca%22_-_jeu_de_cartes,_estampe_-_btv1b10539491r>. Notice: <https://catalogue.bnf.fr/ark:/12148/cb40918774n> |
| Visconti-Sforza | Only 20 of 22 trumps survive (Devil and Tower are lost: <https://en.wikipedia.org/wiki/Visconti-Sforza_tarot_deck>). The Commons set is scanned from a modern facsimile; the Morgan's terms could not be fetched. Public-domain status of a usable scan not shown |
| Sola Busca | Trumps are a different set of named figures; Commons scans are 474 px wide; the painted deck is in an Italian state collection whose reproduction rules apply apart from copyright (<https://commons.wikimedia.org/wiki/Template:Italy-MiBAC-disclaimer>) |
| Minchiate | The deck has 40 trumps and no Popess (<https://en.wikipedia.org/wiki/Minchiate>): it does not map onto the 22 |
| Grand Etteilla | The structure and card names differ ("Le Chaos", "La Lumière"): it does not map onto the 22 |
| Tarot de Besançon | Juno and Jupiter replace Popess and Pope; the only tagged Commons set is 298 px wide; the BnF sets' tags were not checked. Status not shown |
| Vandenborre, 1JJ Swiss, Tarocco Bolognese | Low-resolution scans from unofficial sources, variant trumps, or no scanned deck found. Status not shown |

No CC0 deck was found. The cleanest terms are the Commons files that
carry the Public Domain Mark with no holder's condition: of the decks
above, only the shipped Waite-Smith set.

## Selection and persistence

**Where the player picks.** The settings popover
(`components/play/SettingsButton.tsx`), in a "Card art" radio group
under Pantheon, built from the registry. The group is hidden while one
skin is registered.

The button is not on every screen, so where a player can pick depends on
the mode and the layout:

| Mode                       | Desktop layout                | Phone layout                |
| -------------------------- | ----------------------------- | --------------------------- |
| Hot-seat (`/play`)         | setup screens and during play | setup screens only          |
| Online room (`/rooms/...`) | during play only              | nowhere in the room         |

`app/play/page.tsx` renders the button on each hot-seat setup screen,
`PlayScreen` only on the non-phone layout, and `app/rooms/[code]/` adds
none. The choice is stored per browser, so one made on `/play` on the
same phone still applies in an online room. #423 does not close the
phone gap; see Filed tickets.

**Per player.** A card skin changes no game state. Each player sees
their own choice; two players in one room may see different decks. The
pantheon setting already works this way.

**Stored locally.** `localStorage` key `sok.cardSkinId`, with a provider
modelled on `lib/settings/pantheon.tsx`: a context, a no-op stub when no
provider is mounted, an unknown stored id kept in storage but resolved
to the default.

**`ArcanumCard` becomes a client component.** To read the active skin it
calls a context hook, so the file gets `'use client'` (#423). Server
pages keep rendering it; they no longer render it as server-only markup.

**The provider differs from the pantheon one in one way.** The pantheon
provider reads `localStorage` in `useState`'s lazy initializer. On a
server-rendered page that makes the first client render differ from the
server's HTML, and React does not patch a mismatched attribute during
hydration: the server-rendered `<image href>` of the default skin would
stay in place under a non-default choice. The card skin provider
therefore starts from the default skin on server and client alike and
reads `localStorage` in an effect after mount. A player with a
non-default skin sees the default art for the first paint, then their
own.

**Schema change: none.** A per-room skin chosen by the host would need
a `rooms.card_skin text` column, a migration after
`0009_extend_seats_to_six.sql`, and a Realtime update. It is not
recommended (Q3) and no ticket is filed for it.

## Delivery

**Size.** A scanned skin is 22 WebPs at 400 px wide: about 1.6 MB for
the current set, 45–85 KB a card. An SVG skin should be smaller; #425
sets no size cap, and the first real SVG deck should propose one.

**Loading.** A skin's files are requested only when a card renders in
that skin, so a skin nobody picks costs a player nothing. Two cases cost
extra:

- A page that is server-rendered with cards on it (`/arcana/<n>`, and
  `/demo/cards` in development) carries the default skin's `<image href>` in its HTML.
  A player with another skin fetches the default art for those cards
  first, then their own.
- A skin switch mid-game fetches up to 22 files once; the browser caches
  them.

No preload is added in v1.

**Repo weight.** Each scanned skin adds about 1.6 MB to `public/` and
source JPEGs to `assets/`: 20 MB for the current set, more for a
larger scan.
That is the price of the byte-identical provenance record from #372.
Q4 asks whether to keep paying it. A generated deck adds no sources
(§ Skin format).

**Visual-regression baselines.**

- The refactor (#422) and the SVG support (#425) must change no pixel:
  their acceptance is the existing baselines passing without an update.
- The default skin stays Waite-Smith, so a new skin's art changes no
  baseline of a route that shows cards.
- #424 also regenerates the three `demo-cards` baselines, because it
  rewrites that page's stale intro text. That is a text change, not an
  art change.
- Each new skin adds one route, `/demo/cards?skin=<id>`, and so three
  baselines (about 1 MB each). That one page shows all 22 cards, which
  is the whole of what a skin changes.
- The credits section (#426) changes the three `about` baselines. Once
  it has landed, **every new skin changes them again**, because the
  section lists each registered skin. A deck ticket regenerates them
  with its own three.
- The picker (#423) sits in a closed popover and changes none.
- New baselines need network access for the web fonts:
  `pnpm e2e:ci visual-regression --update-snapshots`.

## Open questions

**Q1. May a deck ship under the BnF's condition on commercial reuse?**
Every new historical deck in the survey comes from a BnF scan. (The
Wirth row also names a second Commons set; its source was not checked.)

- What is the same as #372: the copyright basis. The cards are public
  domain, a faithful scan adds no new US copyright, and the Commons
  mirrors are tagged public domain.
- What is new: the BnF's condition. The shipped Waite-Smith files are
  not BnF scans, so #372 never weighed it. The BnF allows non-commercial
  use with a source credit and asks for its authorisation and a fee for
  commercial use.
- What the credit covers: non-commercial use only. The game is free
  today. If the game, or anyone who reuses the repo, puts these files to
  commercial use, the credit does not meet the BnF's condition.
- How it sits with the format's rule: the rule refuses art under a
  non-commercial licence. The BnF's condition is not a licence on the
  work, but in practice it has the same effect on these files. Option A
  is therefore a stated exception to the spirit of that rule, recorded
  in the skin's `holderTerms`, not something the rule already allows.

Options:

- A. Use the Commons-mirrored files, show the credit "Source:
  gallica.bnf.fr / BnF", and record the condition in `holderTerms` and
  in the skin's `LICENSE.md`. **Recommended only if you treat the game as
  non-commercial.** The pantheon plan
  (`docs/plans/pantheon-image-generation.md`, question 2: "Is the game
  commercial, now or later?") recommends treating it as commercial. If
  you accept that recommendation, or may go commercial later, choose B
  or C: the two answers must agree.
- B. Write to the BnF for confirmation before shipping any BnF deck.
- C. Ship no BnF deck; skins are Waite-Smith and project-made art only.

#424 does not start until this is answered.

**Q2. Which historical decks, after Dodal?** No ticket is filed for
these: each is a copy of #424 and waits on Q1 and on how Dodal looks in
the art zone.

- A. Wirth 1889 (exactly 22 cards, high resolution, clean dates), then
  Noblet and Conver, each once its completeness is checked.
  **Recommended.**
- B. Dodal only: one historical deck is enough.
- C. As A, and Viéville too, with its trumps matched by hand.

**Q3. Per player or per room?**

- A. Per player, local. **Recommended**: no schema change, matches the
  pantheon setting.
- B. Per room, host picks: everyone sees one deck. Needs
  `rooms.card_skin` and a migration.

**Q4. Keep full-resolution source scans in the repo for every deck?**

- A. Yes, as #372 did: byte-identical files and a SHA-1 table.
  **Recommended**: it is the only provenance record that can be
  re-checked offline.
- B. Keep only the SHA-1 table and the source URLs; download on rebuild.
  Saves about 20 MB a deck, and breaks if Commons renames a file.

**Q5. Should a skin be able to replace the card back?**

- A. Not in v1. **Recommended**: the back is a drawn SVG with no deck
  art. The survey did not open the images, so whether any scan has a
  back worth showing is not known.
- B. Add an optional `back` file to `CardSkin` when the first deck wants
  one.

**Q6. Show the whole card, not a slice?** Today the art zone shows a
band 45% of a scan's height. If the Dodal cards show full-length
figures with the title at the foot, a slice cuts each figure at the
waist. Nobody has looked at the images yet, so this is not known.

- A. Keep the art zone; tune `aspect` and `cropTop` per skin, and
  `cropTop` per card where needed. **Recommended** for v1: no layout change, and #424
  has a manual check of all 22 cards.
- B. Add a second card layout that shows the full card with the letter
  and name overlaid. A design ticket of its own, after Dodal shows
  whether A is good enough.

**Q7. Does the repo get a licence file?** Not a skin question, but it
touches Q1. Today the repo is public and has no repository-wide licence
file, so the project grants no permission to reuse its code or
third-party art. Two folders differ: `assets/audio/LICENSE.md` and
`assets/portraits/LICENSE.md` waive the project's own rights in those
files (CC0). A licence file that covered the whole repo would change
that: it would appear to grant commercial reuse of files on which the
BnF sets a condition, and of any other art the project does not own.

- A. No repository-wide licence file yet. **Recommended**: nothing in this plan needs
  one, and the choice of a code licence deserves its own decision.
- B. Add a licence file for the code that excludes third-party card art
  in so many words and points to each skin's `LICENSE.md`.

Under either option, a skin's own `LICENSE.md` states the terms of its
files.

## Filed tickets

Five tickets, in dependency order: #424 comes last because it needs
#423 and #426.

| Ticket | Slice | Depends on |
| ------ | ----- | ---------- |
| #422 | Skin manifest format, registry and the default Waite-Smith skin; no visual change | none |
| #423 | Per-player card skin setting and the settings picker | #422 |
| #425 | SVG card skins: safety check, `treatment` and `tint` | #422 |
| #426 | Card art credits on `/about`, generated from the registry | #422 |
| #424 | Tarot de Marseille skin from the Jean Dodal deck (BnF scan) | #422, #423, #426, and the owner's answer to Q1 |

Not filed, and why:

- **Further historical decks** (Wirth, Noblet, Conver): wait on Q1 and
  Q2.
- **The first project-made deck**: waits on the art. #425 makes the
  registry ready for an SVG deck; a generated pantheon deck is the
  pantheon plan's proposed ticket 7.
- **Per-room skins, a skinnable card back, a full-card layout**: Q3, Q5
  and Q6.
- **A settings button on the phone play screen and the online lobby**:
  the gap is older than skins (the pantheon setting has it too) and is a
  layout decision, not a skin slice. Until it is closed, a phone player
  in an online room picks a card skin on `/play` first.
- **Tree skins**: #412 and its own tickets.

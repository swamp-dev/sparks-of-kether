# Plan: skinnable tarot cards

Ticket: #410. Status: plan only. No game code or deck asset changes with
this document. The implementation tickets are listed under
[Filed tickets](#filed-tickets).

The owner's request (orchestrator pane, 2027-01-02): "the tarot cards
are skinnable too, from custom svgs we will generate to the marseille
and any other popular tarots that are in the public domain."

This document also decides the **skin format shared with the tree
skins** (#412). The tree plan aligns with § Skin format here.

## Current rendering

**One component draws every card face.** `components/cards/ArcanumCard.tsx`
renders an inline SVG with a 200×320 viewBox (5:8 portrait) in three
zones:

| Zone   | y range  | Content                                                       | Source                        |
| ------ | -------- | ------------------------------------------------------------- | ----------------------------- |
| Letter | 0–88     | Hebrew letter, radial accent glow                             | `data/letters.ts`, game data  |
| Art    | 88–230   | Card image in a 180×142 window, dark duotone filter, 12% tint | the only part a skin replaces |
| Footer | 230–320  | Card name, attribution label, accent band                     | `data/arcana.ts`, game data   |

The accent colour comes from `attributionColor(arcanum.attribution)`
(`data/attribution-colors.ts`); ground and text colours from
`data/colors.ts` (`GROUND`, `VEIL`).

**The art zone shows a slice, not the whole card.** The image is scaled
to the zone's width (180 units), its height is assumed to be
180 × 1.74, it is shifted up 10 units to hide the scan's top border and
numeral, and `preserveAspectRatio="xMidYMin slice"` plus a clip rect
show the top 142 units. About the top 45% of each scan is visible. The
1.74 aspect and the 10-unit crop are constants in the component, tuned
to the Pam-A scans.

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

**Call sites** (all pass only a number or an `Arcanum`):
`components/hand/Hand.tsx`, `components/game/DiscardPile.tsx`,
`components/game/DiscardBrowseOverlay.tsx`,
`components/codex/ArcanumDetail.tsx`,
`components/setup/sign-picker/SignStage.tsx`, `app/demo/cards/page.tsx`.

**The card back** is `components/hand/CardBack.tsx`: a drawn SVG, no
image file, same 200×320 footprint.

**Not in use for the face:** `components/cards/glyphs.tsx` and
`glyph-mapping.ts` hold an earlier drawn-glyph vocabulary. `ArcanumCard`
does not import them.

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
  provenance: {
    maker: string; // 'Pamela Colman Smith', 'Jean Dodal', 'Sparks of Kether'
    date: string; // '1909', '1701-1715', '2027'
    edition?: string; // the printing or scan: '1910 "Pam-A" printing'
    holder?: string; // holding institution
    sourceUrl?: string; // where the files came from
    creditLine?: string; // shown verbatim when the source asks for one
    licenceFile: string; // repo path of the LICENSE.md with the per-file table
  };
  licence: {
    status: 'public-domain' | 'cc0' | 'cc-by' | 'project-original';
    basis: string; // one sentence: why this status holds
    evidence: string[]; // URLs; at least one, except for 'project-original'
  };
}
```

Rules that hold for both kinds:

| Topic          | Rule                                                                                                  |
| -------------- | ----------------------------------------------------------------------------------------------------- |
| Manifests      | `data/skins/<kind>/<id>.ts`, registered in `data/skins/<kind>/index.ts`                               |
| Shipped assets | `public/skins/<kind>/<id>/`                                                                           |
| Source assets  | `assets/skins/<kind>/<id>/` with `LICENSE.md` and `SHA1SUMS`                                          |
| Fallback       | every missing piece falls back to that kind's default skin; an unknown id resolves to the default     |
| Validation     | a unit test validates every registered skin; a skin with no licence evidence fails CI                 |
| Setting        | one `localStorage` key per kind: `sok.cardSkinId`, `sok.treeSkinId`                                   |
| Demo URL       | the kind's demo route takes `?skin=<id>`                                                              |
| Credits        | `/about` lists every registered skin from the registry                                                |
| Accepted       | `status` values are the whole list: no non-commercial, no-derivatives or unknown-provenance art ships |

Two independent choices, not packs: a player may pair an oak tree with
Marseille cards. A themed pair (a Nordic tree and a matching deck) is
two skins with related names. A "pack" that sets both at once can be
added later as a list of two ids; it needs no format change.

The existing Waite-Smith files stay in `public/rider-waite-cards/`; the
default card skin points there through `basePath`. Moving them buys
nothing.

**For #412:** `TreeSkin` extends `SkinManifestBase`; tree manifests live
in `data/skins/tree/` and tree assets in `public/skins/tree/<id>/`. #422
creates `data/skins/types.ts`. The tree-specific fields (tokens, layers)
are the tree plan's to define.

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

| Field                           | Required | Notes                                                               |
| ------------------------------- | -------- | ------------------------------------------------------------------- |
| envelope fields                 | yes      | see above                                                           |
| `basePath`, `format`, `art`     | yes      |                                                                     |
| `cards`                         | yes      | may be partial; a missing card comes from the default skin          |
| `cardArt`                       | no       | for a card whose figure sits lower or higher than the deck's others |
| `provenance.creditLine`, `edition`, `holder` | no | required in practice for a scanned deck                       |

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

**The card back is not part of a card skin in v1.** It is a drawn SVG
with no deck-specific art. See Q5.

### Custom SVG skins and how they differ from scans

|              | Scanned deck                                | Custom SVG deck                                    |
| ------------ | ------------------------------------------- | -------------------------------------------------- |
| Files        | WebP, 400 px wide, derived from kept JPEGs  | SVG, kept as authored                              |
| Aspect       | the deck's own (1.68–1.86 in the survey)    | drawn to the art zone: 180×142, so `cropTop: 0`    |
| Text         | printed titles, cropped out where possible  | none: no `<text>` in the file                      |
| Treatment    | `void` (the duotone hides scan colour casts)| `natural`, drawn in the game's palette             |
| Sefirah tint | `tint: true`, as today                      | `tint: true` gives per-card accent for free        |
| Provenance   | source, edition, SHA-1 table                | `project-original`, plus the generator record (#409) |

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
   self-contained. A unit-tested check (`checkSkinSvg`, #425) refuses
   `<script>`, `<foreignObject>`, `<text>`, event attributes and any
   `href` or `url()` that leaves the file.

Inline React SVG components, which could read CSS variables, are
rejected for v1: they put 22 drawings per skin into the JS bundle and
make a skin code instead of data.

## Deck survey

**Method and its limits.** A research subagent fetched the pages cited
below on 2027-01-02. Licence tags and pixel sizes come from the
Wikimedia Commons API; card counts come from Bibliothèque nationale de
France (BnF) catalogue notices. It did not open the images, so "78
cards" rests on the catalogue. Gallica, the British Museum, the Morgan
Library, Yale and EUR-Lex refused automated fetches; nothing in this
survey rests on their terms pages. **A ticket that adds a deck
re-verifies its own source, per file, before download** (#424 does).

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
contract term of the library, not a copyright claim, and the Commons
mirrors carry public-domain tags. Whether it matters for this repo is
Q1.

### Included

| Deck | Maker, place, date | Source and scan | Evidence for public domain | Fit |
| ---- | ------------------ | --------------- | -------------------------- | --- |
| Waite-Smith (shipped) | Pamela Colman Smith and A. E. Waite; Rider, London, 1909; 1910 "Pam-A" printing | Commons set "Rider-Waite-Smith tarot deck (TaionWC)", about 1100×1920; per-file table in `assets/rider-waite-cards/LICENSE.md` | Published 1909 (US). Smith died 1951, so life + 70 ended with 2021. Commons tags `PD-old-80-expired`, `CC-PD-Mark`. <https://en.wikipedia.org/wiki/Rider%E2%80%93Waite_Tarot> | Native. "RIDER-WAITE" is a live US trademark of U.S. Games Systems (<https://tsdr.uspto.gov/statusview/sn90464140>): the skin is named Waite-Smith |
| Tarot de Marseille, Dodal | Jean Dodal, Lyon, 1701–1715 | BnF, Gallica ark `btv1b10537343h`, mirrored on Commons; 156 views, 1622×2957. Notice: <https://catalogue.bnf.fr/ark:/12148/cb40918567t> ("1 jeu de 78 cartes", "[entre 1701 et 1715]") | Printed over 300 years ago. Commons tags `PD-France`, `PD-US-expired`, `PD-old-assumed`. Public domain on age in the US and under life + 70 | Standard 22 trumps, Marseille order, archaic labels. **First historical skin (#424)** |
| Tarot de Marseille, Noblet | Jean Noblet, Paris, about 1650–1659 | BnF, Gallica ark `btv1b105109641`, on Commons; 154 views, 1387×2241. Notice: <https://catalogue.bnf.fr/ark:/12148/cb43634904c> | About 370 years old. Commons tags `PD-old-assumed`, `PD-US-expired`, `PD-France` | Standard trumps. 154 views is two short of 78 fronts and backs: check the 22 trumps are all there. Small cards (9.2 × 5.7 cm) |
| Oswald Wirth, 1889 | Oswald Wirth (1860–1943), Paris, 1889 | BnF, Gallica ark `btv1b105110785`, 2027×3433; per-card set at <https://commons.wikimedia.org/wiki/Category:Oswald_Wirth_tarot_deck> (909×1536). Notice: <https://catalogue.bnf.fr/ark:/12148/cb409175787> ("22 cartes", "les 21 atouts et du Fou") | Published 1889 (US). Wirth died 1943, so life + 70 ended with 2013. Commons tags `PD-old-auto-expired`, `PD-US-expired`, `PD-France` | Exactly 22 majors, which is what the game uses. Only the 1889 deck: later Wirth editions were not checked |

### Included with a caveat to clear first

| Deck | Maker, place, date | Source and scan | Evidence for public domain | Caveat |
| ---- | ------------------ | --------------- | -------------------------- | ------ |
| Tarot de Marseille, Conver | Nicolas Conver, Marseille, plates dated 1760; BnF printing 1809–1833 | BnF, Gallica ark `btv1b10520316w`, on Commons; 1575×2890. Notice: <https://catalogue.bnf.fr/ark:/12148/cb43706229t> | Printing about 200 years old. Commons tags `PD-France`, `PD-old-auto-expired` | 132 views for 78 cards: completeness not shown. Do **not** use <https://commons.wikimedia.org/wiki/Category:Tarot_de_Marseille_-_Nicolas_Conver_1760>: those files are a 2020 reprint tagged `cc-by-sa-4.0` |
| Viéville | Jacques Viéville, Paris, about 1650 | BnF, Gallica ark `btv1b10510963k`; 156 views, 1706×3026. Notice: <https://catalogue.bnf.fr/ark:/12148/cb435729098> | About 375 years old. Commons tag `PD-US-expired` only | Different trump order and some different designs: each trump must be matched by hand, and trump labels were not verified |
| Della Rocca pattern (soprafino family) | Armanino, Genoa, about 1887 | BnF, Gallica ark `btv1b10539491r`; 1595×2669. Notice: <https://catalogue.bnf.fr/ark:/12148/cb40918774n> | Published about 1887 (US). Commons tags `PD-France`, `PD-US-expired`, `PD-old-assumed` | The artist's death date is not established, so the life + 70 status rests on an assumption. Trump naming not verified |

### Excluded

| Deck | Reason |
| ---- | ------ |
| Thoth (Crowley, Harris) | In copyright. Frieda Harris died 1962 (<https://en.wikipedia.org/wiki/Lady_Frieda_Harris>), so life + 70 runs to the end of 2032; first printed 1968, after the US cutoff (<https://en.wikipedia.org/wiki/Thoth_Tarot>) |
| U.S. Games 1971 Waite recolour and its variants | Copyright claimed in the new colouring (`assets/rider-waite-cards/LICENSE.md`) |
| Modern Marseille restorations (Grimaud/Marteau 1930, Camoin-Jodorowsky 1997, Flornoy, the 2020 Conver reprint) | 20th and 21st century derivative works; the CBD Tarot is non-commercial (`assets/rider-waite-cards/LICENSE.md`) |
| Visconti-Sforza | Only 20 of 22 trumps survive (Devil and Tower are lost: <https://en.wikipedia.org/wiki/Visconti-Sforza_tarot_deck>). The Commons set is scanned from a modern facsimile; the Morgan's terms could not be fetched. Public-domain status of a usable scan not shown |
| Sola Busca | Trumps are a different set of named figures; Commons scans are 474 px wide; the painted deck is in an Italian state collection whose reproduction rules apply apart from copyright (<https://commons.wikimedia.org/wiki/Template:Italy-MiBAC-disclaimer>) |
| Minchiate | Public-domain scans exist, but the deck has 40 trumps and no Popess (<https://en.wikipedia.org/wiki/Minchiate>): it does not map onto the 22 |
| Grand Etteilla | Public-domain scans exist, but the structure and card names differ ("Le Chaos", "La Lumière"): it does not map onto the 22 |
| Tarot de Besançon | Juno and Jupiter replace Popess and Pope; the only tagged Commons set is 298 px wide; the BnF sets' tags were not checked. Status not shown |
| Vandenborre, 1JJ Swiss, Tarocco Bolognese | Low-resolution scans from unofficial sources, variant trumps, or no scanned deck found. Status not shown |

No CC0 deck was found. The cleanest terms are the Commons files that
carry the Public Domain Mark with no contract of their own.

## Selection and persistence

**Where the player picks.** The settings popover
(`components/play/SettingsButton.tsx`), in a "Card art" radio group
under Pantheon, built from the registry. The group is hidden while one
skin is registered.

**Per player.** A card skin changes no game state. Each player sees
their own choice; two players in one room may see different decks. The
pantheon setting already works this way.

**Stored locally.** `localStorage` key `sok.cardSkinId`, with a provider
that copies `lib/settings/pantheon.tsx`: SSR-safe read, re-sync on
mount, an unknown stored id kept but resolved to the default. The first
server-rendered paint uses the default skin, then switches; the pantheon
setting has the same one-frame behaviour.

**Schema change: none.** A per-room skin chosen by the host would need
a `rooms.card_skin text` column, a migration after
`0009_extend_seats_to_six.sql`, and a Realtime update. It is not
recommended (Q3) and no ticket is filed for it.

## Delivery

**Size.** A scanned skin is 22 WebPs at 400 px wide: about 1.6 MB for
the current set, 45–85 KB a card. An SVG skin should be smaller; #425
sets no size cap, and the first real SVG deck should propose one.

**Loading.** Only the active skin's files are requested, each when its
card first renders, so an unused skin costs a player nothing. A skin
switch mid-game fetches up to 22 files once; the browser caches them.
No preload is added in v1.

**Repo weight.** Each scanned skin adds about 1.6 MB to `public/` and
source JPEGs to `assets/`: 20 MB for the current set, more for a
larger scan.
That is the price of the byte-identical provenance record from #372.
Q4 asks whether to keep paying it.

**Visual-regression baselines.**

- The refactor (#422) and the SVG support (#425) must change no pixel:
  their acceptance is the existing baselines passing without an update.
- The default skin stays Waite-Smith, so no existing baseline changes
  when a skin is added.
- Each new skin adds one route, `/demo/cards?skin=<id>`, and so three
  baselines (about 1 MB each). That one page shows all 22 cards, which
  is the whole of what a skin changes.
- The credits section (#426) changes the three `about` baselines.
- The picker (#423) sits in a closed popover and changes none.
- New baselines need network access for the web fonts:
  `pnpm e2e:ci visual-regression --update-snapshots`.

## Open questions

**Q1. Is the BnF's fee claim on commercial reuse acceptable for this
repo?** Every new historical deck in the survey is a BnF scan. The art
is public domain and the Commons mirrors are tagged so; the BnF asks for
a source credit on non-commercial use and a fee on commercial use. The
game is free, but the repo is public and has no licence file, so others'
reuse is undefined.

- A. Use the Commons-mirrored files, credit "Source: gallica.bnf.fr /
  BnF", and record the BnF term in the skin's `LICENSE.md`.
  **Recommended:** it is the same basis #372 accepted for the current
  art, and the credit meets the non-commercial term.
- B. Write to the BnF for confirmation before shipping any BnF deck.
- C. Ship no BnF deck; skins are Waite-Smith and custom SVG only.

#424 does not start until this is answered.

**Q2. Which historical decks, after Dodal?** Recommended order: Wirth
1889 (exactly 22 cards, high resolution, clean dates), then Noblet, then
Conver once its completeness is checked. Viéville and Della Rocca only
if wanted. No ticket is filed for these: each is a copy of #424 and
waits on Q1 and on how Dodal looks in the art zone.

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
  art, and none of the surveyed scans has a back worth showing.
- B. Add an optional `back` file to `CardSkin` when the first custom SVG
  deck wants one.

**Q6. Show the whole card, not a slice?** Today the art zone shows about
the top 45% of a scan. A Marseille card's figure fills the whole card,
so a slice may cut it at the waist.

- A. Keep the art zone; tune `aspect` and `cropTop` per skin, and per
  card where needed. **Recommended** for v1: no layout change, and #424
  has a manual check of all 22 cards.
- B. Add a second card layout that shows the full card with the letter
  and name overlaid. A design ticket of its own, after Dodal shows
  whether A is good enough.

**Q7. Does the repo get a licence file?** Not a skin question, but Q1
turns on it: with no licence, the project grants nobody reuse rights, so
the BnF's commercial term cannot be breached downstream by the project's
own grant. Owner's call; no recommendation here.

## Filed tickets

In dependency order. None carries `agent-proposed`: the owner asked for
them. Five tickets, so no Epic.

| Ticket | Slice | Depends on |
| ------ | ----- | ---------- |
| #422 | Skin manifest format, registry and the default Waite-Smith skin; no visual change | none |
| #423 | Per-player card skin setting and the settings picker | #422 |
| #424 | Tarot de Marseille skin from the Jean Dodal deck (BnF scan) | #422, and the owner's answer to Q1 |
| #425 | SVG card skins: safety check, `treatment` and `tint` | #422 |
| #426 | Card art credits on `/about`, generated from the registry | #422 |

Not filed, and why:

- **Further historical decks** (Wirth, Noblet, Conver): wait on Q1 and
  Q2.
- **The first custom SVG deck**: waits on the art, which the pantheon
  image plan (#409) is to produce. #425 makes the registry ready for it.
- **Per-room skins, a skinnable card back, a full-card layout**: Q3, Q5
  and Q6.
- **Tree skins**: #412 and its own tickets.

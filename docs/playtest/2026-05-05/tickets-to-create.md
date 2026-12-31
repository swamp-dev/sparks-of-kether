# Tickets to create — 2026-05-05 playtest follow-ups

User-driven findings from a hands-on session, triaged against the
playtest README and existing closed/open tickets. Each entry below
is ticket-ready: copy the body straight into `gh issue create` (or
use the `create-issues` skill to batch).

Triage legend:

- **NEW** — not in `docs/playtest/2026-05-05/README.md` and no
  existing ticket covers it.
- **EXTENDS README #N** — README flagged a related issue but didn't
  go far enough; this ticket sharpens the scope.
- **POSSIBLE REGRESSION** — an existing closed ticket should already
  cover this; needs investigation before filing.

---

## 1. `feat(sign-picker): increase text size + readability across center stage`

**Triage:** NEW. README rated the sign picker V=5/F=5/T=5/D=5 — missed
the readability issue entirely.

**Context:**
At the sign picker (`/play` post-load, `play-sign-picker-desktop.png`),
the center-stage layout is theatrically correct but the supporting text
is too small to read comfortably from a normal viewing distance:

- "SOUL CARD: THE EMPEROR · PATH 15" caption (small caps, ~12px).
- `FIRE` / `CARDINAL` chip labels.
- `harmony +2` / `passion -1` etc stat tilt rows.
- `SOUL DOORS` heading + `חכמה CHOKMAH` / `תפארת TIFERET` chip labels.
- The mini Major Arcana card preview ("THE EMPEROR / 04 / Aries").

The Aries name itself is large (display face) — the typographic
hierarchy collapses everything else into a flat small-caps register.

**Scope:**
- Bump body text on the sign picker stage by one step (Tailwind
  `text-sm` → `text-base`, or equivalent per `docs/typography.md`).
- Stat tilt rows: increase to readable size; consider stacking the
  two columns into one column at narrower widths so each row gets
  more horizontal real estate.
- Soul Doors chip labels: bump up; the Hebrew should follow the
  `+1 step` rule from `docs/typography.md`.
- Mini Arcana card: enlarge so "04 / The Emperor / Aries" is legible.

**Files:**
- `components/setup/sign-picker/SignStage.tsx`
- `components/setup/sign-picker/__tests__/SignStage.test.tsx` (verify
  text-size assertions if any)

**Acceptance criteria:**
- [ ] At desktop 1280×800 the SOUL CARD caption, stat tilts, and
      SOUL DOORS chips are readable at arm's length without zoom.
- [ ] Hebrew rendered +1 step larger than adjacent English per
      `docs/typography.md`.
- [ ] Visual-regression baselines updated.
- [ ] Mobile check confirms the bumped sizes don't break the
      single-sign full-screen layout.

**References:**
- `play-sign-picker-desktop.png` (this playtest).
- Issue #314 (the sign picker as character creation).

---

## 2. `feat(blessing): page redesign — orb label, copy split, layout, fit-on-desktop`

**Triage:** NEW. README mentioned the Crown halo could carry more
weight (delight finding #4) but missed the broader ergonomics
problems.

**Context:**
The Sefirot Blessing screen has accumulated five distinct ergonomics
problems that a single redesign pass should address (`play-ritual-step1-desktop.png`,
images shared by user):

1. **Orb label.** The center orb shows a single Hebrew letter
   (`כ` for Kether). The letter alone reads as decorative — not as
   the Sefirah's name. Replace with the **English transliteration of
   the Hebrew name** (`Kether`, `Chokmah`, `Binah`, `Chesed`,
   `Gevurah`, `Tiferet`, `Netzach`, `Hod`, `Yesod`, `Malkuth`).
   Keep the Hebrew rendering, but smaller and as a secondary label
   under the transliteration. The current "Crown" / "Beauty"
   English-meaning label below the orb can stay but moves to a
   tertiary line.

2. **Quote register mismatch.** The blessing-screen quote (e.g. for
   Kether-Aries, "We will receive you when all return. Your fire,
   the threshold remembers, opens the way.") reads like avatar
   verdict copy from `data/sefirah-voices.ts` (#251 / #253). That
   table is shaped for *encounter* moments — pre-roll flavor at a
   gate. The blessing ceremony is a *receiving* moment — the player
   isn't being challenged; they're being granted a portion of the
   Sefirah's stat. The current copy is borrowed from the wrong table.
   Need ceremonial-register copy specific to the blessing ritual:
   sign-aware (per #251 infrastructure), but worded as gift-receiving
   not as gate-challenge. Probably a new `data/sefirah-blessings-ceremony.ts`
   table OR a new `tone: 'blessing' | 'encounter'` discriminator on
   the existing voices table.

3. **Skip affordance styling.** Today `Skip — roll all remaining` is
   a tiny low-opacity text link below the Roll button. Per the
   ergonomics here it should be either (a) a real secondary button
   (with proper styling, focus ring, padding) OR (b) a top-right link
   in the page chrome. The current rendering reads as developer
   ephemera, not a deliberate UX affordance.

4. **Cluttered text density.** STEP 1 OF 10 / orb / English name /
   Hebrew / quote / `Receive your portion of...` / STAT: UNITY /
   Roll button / Skip link / BLESSINGS RECEIVED ledger header / 10
   ledger rows — too many distinct text elements stacked vertically.
   At least two opportunities for consolidation: (a) STAT: UNITY can
   live inside the orb chrome, not as a separate label; (b)
   `Receive your portion of...` and the quote could combine into a
   single italic blessing-line.

5. **Vertical-only layout doesn't use desktop.** On desktop today,
   the orb + ceremony fills upper half; the ledger fills lower half;
   on a 1280×800 viewport the user has to **scroll** to see the
   ledger. Should be a two-column layout on desktop:
   - Left column: ceremony (orb / name / quote / Roll affordance).
   - Right column: BLESSINGS RECEIVED ledger.
   Mobile keeps the current vertical stack.

**Scope:**
- Refactor `BlessingRitual.tsx` to a two-column layout on desktop
  (≥768px), single column on mobile.
- Replace orb-center single Hebrew letter with English transliteration;
  keep Hebrew name as secondary, English meaning as tertiary.
- Reword the skip affordance into a real button with secondary styling.
- Author or repurpose blessing-ceremony-specific copy table.
- Tighten vertical text rhythm: combine where possible.

**Files:**
- `components/setup/BlessingRitual.tsx` (layout + orb + skip button)
- `components/setup/RitualLedger.tsx` (now sits in right column on
  desktop)
- `data/sefirah-blessings.ts` OR new `data/sefirah-blessings-ceremony.ts`
- `lib/quote-for-blessing.ts` (or wherever `quoteForBlessing` lives —
  may need a new `quoteForCeremony` helper if a new table is added)
- Tests in `components/setup/__tests__/BlessingRitual.test.tsx`

**Acceptance criteria:**
- [ ] At desktop 1280×800 the entire blessing surface — orb,
      ceremony copy, Roll button, full 10-row ledger — fits on
      screen without scrolling.
- [ ] Orb shows the transliteration (`Kether`, `Chokmah`, etc.) as
      the primary label.
- [ ] Skip affordance renders as a proper secondary button with focus ring.
- [ ] Ceremony quotes read as gift-receiving, not gate-challenge.
- [ ] Mobile retains a single-column vertical stack (verify via
      visual regression).
- [ ] axe clean.
- [ ] `pnpm ci:local` clean.

**References:**
- `play-ritual-step1-desktop.png` (this playtest)
- User images #2 and #3 (mid-ritual)
- Issue #251 (Voices Epic — established the per-sign quote table; this
  ticket either extends or splits that table)
- `docs/typography.md` § Hebrew sizing

**Out of scope:**
- Per-Sefirah halo glow on the orb — that's a separate ticket
  (see #5 below).

---

## 3. `feat(tree): use Hebrew transliterations as Sefirah labels in-game (not English meanings)`

**Triage:** NEW. README didn't catch this. Closed ticket **#214**
(`feat(tree): declutter Sefirah labels — keep only the English
Hebrew-name spelling`) was the *labels declutter* pass — it left
"Crown / Wisdom / Beauty" English-meaning labels in place. The user's
ask is the next step: replace meanings with transliterations.

**Context:**
The in-game Tree of Life renders sphere labels as English meanings —
`CROWN`, `UNDERSTANDING`, `WISDOM`, `SEVERITY`, `MERCY`, `BEAUTY`,
`SPLENDOR`, `VICTORY`, `FOUNDATION`, `KINGDOM` (visible in the user's
shared in-game screenshot). The data layer (`data/sefirot.ts`) has
both `hebrewName` (כתר etc.) and `englishName` ("Crown" etc.) but NO
transliteration field. The transliteration *is* available
indirectly via the `key` field (`'kether'`, `'chokmah'`, `'tiferet'`)
which is already used as the canonical identifier elsewhere.

**Scope:**
- Add a `transliteration` field to the Sefirah type and populate it
  for all 10: Kether / Chokmah / Binah / Chesed / Gevurah / Tiferet /
  Netzach / Hod / Yesod / Malkuth. (Or: derive from `key` via
  capitalize — but a dedicated field reads cleaner and supports
  diacritics if we ever want them: `Tiph'ereth` etc.)
- Update `TreeBoard.tsx` to render the transliteration as the
  in-game label.
- Codex pages, blessing screens, encounter modal — review whether
  any of those should also switch from English meaning to
  transliteration. Probably the codex Sefirah page should show all
  three: transliteration as title, Hebrew as primary, English meaning
  as gloss. But that's a separate decision per surface.

**Files:**
- `data/types.ts` (Sefirah type)
- `data/sefirot.ts` (the 10 Sefirah entries)
- `components/tree/TreeBoard.tsx` (label rendering)
- `components/tree/__tests__/` (label test updates)

**Acceptance criteria:**
- [ ] In-game Tree shows `KETHER` / `CHOKMAH` / `BINAH` / `CHESED` /
      `GEVURAH` / `TIFERET` / `NETZACH` / `HOD` / `YESOD` / `MALKUTH`
      (or stylized variant, capitalization at design's discretion).
- [ ] Visual-regression baselines updated.
- [ ] Codex Sefirah pages review — make a decision on whether to
      switch them, document in PR.

**References:**
- User's in-game Tree screenshot (the one with CROWN / UNDERSTANDING / etc.)
- Closed #214 (the labels declutter pass — this is its successor)
- `data/sefirot.ts:14-`

---

## 4. `feat(tree): in-game spheres carry the home-page glow — halos, breath, color tokens`

**Triage:** EXTENDS README delight finding #4 (Crown blessing halo).
Closed #312 (`make the Tree of Life breathe — halos, hover,
path-light-from-card`) shipped halos somewhere — but they're not
visible on the in-game `/play` board (user's image #5 confirms flat
colored circles).

**Context:**
The home page (`home-desktop.png`) shows lit Sefirot with halos in
their colors — that's the visual that promises the journey. The
in-game Tree (user's image #5, also `play-mid-game-desktop.png`)
renders the same Sefirot as **flat colored circles with no halo
glow**. The hero promise on the home page does not carry over to
the screen the player actually plays on.

Either #312's breath/halo treatment was scoped to the home page only,
or it regressed in the in-game surface, or there's a code path that
renders the in-game Tree without the same `boxShadow.glow.<sefirah>`
tokens.

**Scope:**
- Audit `components/tree/TreeBoard.tsx` to see whether
  `boxShadow.glow.<sefirah>` tokens are applied to in-game
  spheres. If not, apply them.
- Apply the same breathing animation per `design/motion.md` to the
  in-game Tree.
- Verify that the home-page Tree uses the same component (or shares
  the visual treatment — no fork between hero and gameplay).
- The user's framing is "this game board should be mesmerizing and
  enchanting" — pulse harder when a Sefirah is challenged / about
  to be challenged / has been collected. Treat the Tree as a
  living surface, not a diagram.

**Files:**
- `components/tree/TreeBoard.tsx`
- `tailwind.config.ts` (verify glow tokens are defined per Sefirah —
  they are, per `docs/motion.md`)
- `components/tree/__tests__/`

**Acceptance criteria:**
- [ ] In-game Tree spheres render with the same halo glow as the
      home page.
- [ ] Sphere halos breathe with the same easing tokens as `design/motion.md`.
- [ ] `prefers-reduced-motion` flattens the breath but keeps the
      halo.
- [ ] Visual-regression updated.

**References:**
- User's image #5 (in-game Tree, no glow).
- `home-desktop.png` (home Tree, with glow).
- Closed #312 (Tree breathes ticket — verify scope).
- `docs/motion.md § halo scale + breath`.

---

## 5. `feat(play): fit Tree of Life + hand on screen without scrolling at desktop+mobile`

**Triage:** NEW. README rated `play-mid-game` D=4 but missed that
the hand sits below the fold and requires scroll.

**Context:**
At desktop 1280×800, the play surface today renders:
- Tree of Life (large, left ~half).
- Player stats / meters / Shells (right ~half).
- Hand fan (bottom).

The hand requires a **scroll** to see in full — confirmed by the
user's image #5 where the right sidebar fills the viewport but the
hand isn't visible. On mobile this is even worse (Tree alone
consumes most of the viewport).

The play surface is the heart of the game. Scrolling between "where
am I on the Tree" and "what cards do I hold" breaks the player's
sense of the game state being one whole.

**Scope:**
- Reduce the in-game Tree scale OR reflow the layout so Tree + hand
  + relevant HUD are simultaneously visible at the canonical
  desktop viewport (1280×800).
- Mobile: a tab/toggle pattern between Tree-and-hand may be
  unavoidable, but desktop should not require scroll.
- The Shells panel is dense — consider collapsing dormant Shells to
  a compact strip, expanding only on hover/tap.
- Per the user's framing: explore a Mac-dock-style hand —
  cards at low scale by default, magnify on hover (CSS transform +
  shadow). Cards-too-small was closed in #132 / #160 but those didn't
  introduce the dock-magnify pattern; that's the new ask.

**Files:**
- `components/game/PlayScreen.tsx` (layout)
- `components/tree/TreeBoard.tsx` (sizing)
- `components/hand/Hand.tsx` (the dock-magnify behavior)
- Tests + visual-regression baselines

**Acceptance criteria:**
- [ ] At 1280×800 desktop, Tree + hand + stat/meters/Shells HUD are
      all simultaneously visible without scroll.
- [ ] Hand cards default to a small/medium scale; the hovered card
      scales up smoothly (Mac-dock magnification).
- [ ] Tab + arrow-key keyboard navigation through the hand keeps the
      same magnification semantics (focused card scales up).
- [ ] `prefers-reduced-motion` flattens the magnification but keeps
      the focus indicator.
- [ ] Mobile layout retains accessible reach to both Tree and hand
      (a tab pattern is acceptable; document the tradeoff in PR).
- [ ] axe clean.

**References:**
- User's image #5 (hand off-screen below the fold).
- Closed #132 (cards too small — the prior pass).
- Closed #160 (card-back motif).
- Closed #38 (mobile responsive layout).

---

## 6. `feat(hand): drag-to-play onto path + drag-to-trash for discard`

**Triage:** NEW. No related ticket found.

**Context:**
Today's interaction model for playing a card: click the card in the
hand, then click a destination Sefirah node on the Tree, and the
player token advances along the path. Discard: the user reports they
"choose the name of the card at the bottom of the screen" — which
is the current discard affordance.

The user wants:
- **Drag a card from the hand directly onto the corresponding path
  on the Tree** to play it.
- **Drag a card to a trash bin** (a new affordance) to discard.

This is a more natural, tactile interaction model for a card game —
matches Slay the Spire / Inscryption / Hearthstone — and shows in a
single gesture which path the card belongs to.

**Scope:**
- Add HTML5 drag-and-drop (or pointer-events-based equivalent) to the
  hand's card components. Touch-friendly fallback on mobile (long-press
  + pan).
- Drop targets:
  - **Tree paths** — each path becomes a drop zone when a card is
    being dragged. Drop fires the `playCard(card, path)` action.
  - **Trash bin** — a new visual element (corner of the screen?) that
    becomes a drop zone when any card is being dragged. Drop fires
    `discardCard(card)`.
- Drag state: card lifts (scale + shadow + slight rotation), Tree
  paths the card is *eligible* for light up (per finding #5 below);
  ineligible paths stay dim.
- Cancel: drop on no target returns the card to hand with a smooth
  return animation.
- Click affordances: keep the click-then-click flow as a fallback for
  keyboard / accessibility, but de-emphasize visually.

**Files:**
- `components/hand/Hand.tsx`
- `components/tree/TreeBoard.tsx` (path drop zones)
- New `components/hand/Trashcan.tsx`
- `engine/turn-machine.ts` or wherever `playCard` / `discardCard`
  dispatchers live
- Tests + e2e

**Acceptance criteria:**
- [ ] Drag a card onto a valid path → card plays.
- [ ] Drag a card onto an invalid path → card returns to hand with a
      shake animation; toast or aria-live announces "this card can't
      be played on that path."
- [ ] Drag a card to the trash → card discards.
- [ ] Touch / mobile: long-press + pan equivalent.
- [ ] Keyboard fallback (click-then-click) preserved.
- [ ] axe clean — drop zones announce themselves to screen readers.
- [ ] e2e: drag-to-play happy path, drag-to-discard happy path,
      drag-to-invalid path rejection.

**References:**
- `design/mechanics.md` § card play resolution.
- User's freeform finding (this playtest, item #4).

---

## 7. `feat(tree): path-light-from-card on hover persists across all play sub-states`

**Triage:** EXTENDS closed #312 (`Tree of Life breathes — halos,
hover, path-light-from-card`). The closed scope landed
path-light-from-card at one moment (likely card-selected /
about-to-play); the user wants this BEHAVIOR persistent across:

- Hovering any card in the hand at any point (decision-time
  feedback).
- After drawing, before ending turn (the user is deciding which to
  discard — needs to see paths to weigh card value).
- Across screens that show the hand at all (not just `/play`).

**Context:**
Path-light-from-card teaches the player "this card opens this path."
Currently it fires only at narrow trigger moments. Surfaceing it on
every card hover, regardless of game sub-state, makes the Tree-hand
relationship continuously legible. Particularly valuable when the
player is *deciding which card to discard* — you can see at a glance
which cards are giving you the most movement options on the Tree.

**Scope:**
- Audit the existing path-light trigger in `TreeBoard.tsx` (per #312).
- Extend to fire on `mouseenter` / `focus` of any hand card,
  regardless of `phase` / `sub-phase`.
- Keep dim during turn-resolution so it doesn't compete with the
  movement animation.
- Touch: on tap-and-hold of a card, paths light. On release, paths
  dim. (Distinct from the drag interaction in finding #4 — both
  patterns coexist.)

**Files:**
- `components/tree/TreeBoard.tsx`
- `components/hand/Hand.tsx` (event wiring)
- `components/hand/HandCard.tsx`
- Tests

**Acceptance criteria:**
- [ ] Hovering any card in the hand at any time during the player's
      turn lights up the corresponding paths on the Tree.
- [ ] Works during the discard-decision sub-state.
- [ ] `prefers-reduced-motion` flattens the path-light to a static
      color change (no glow).
- [ ] Visual-regression updated.

**References:**
- User's freeform finding (this playtest, item #5).
- Closed #312 (the original ticket — confirm what scope it covered).

---

## 8. `feat(play): seed hot-seat hand RNG with time, not the fixed demo constant`

**Triage:** NEW. README didn't catch this — the hand was identical
each capture but I didn't think to compare across runs.

**Context:**
`app/play/page.tsx:43` defines `const RNG_SEED = 1729; // arbitrary;
the seed itself doesn't matter for a demo`, used to seed both
players' ritual RNGs (`RNG_SEED`, `RNG_SEED + 1`) and the
`playRng` (`RNG_SEED + 2`). The fixed seed is correct for tests
(reproducible) and was the right call when hot-seat was a
demo-only surface. But for actual gameplay, every hot-seat session
deals the **identical hand** in the **identical play order** —
which the user confirmed: "The cards are always the same in the
hotseat run."

A repeat play of the same scenario is not a meaningful repeat play.

**Scope:**
- Replace the fixed `RNG_SEED = 1729` constant with a time-derived
  seed at session start: `Date.now()` is sufficient and obvious;
  `crypto.getRandomValues(new Uint32Array(1))[0]` is more robust if
  we want full uniformity.
- Two-player ritual seeds remain `seed + 0` and `seed + 1` so each
  player still gets independent ritual sequences within a session.
- `playRng` gets `seed + 2`.
- Surface the seed in dev tooling (e.g. console.log on session start,
  or as a small `?seed=12345` query param accessor) so a player who
  hits an interesting hand can capture and replay it later.
- Tests / e2e specs that *need* determinism: keep using the explicit
  `seededRng(N)` they already use — they don't go through
  `app/play/page.tsx`'s seed.

**Files:**
- `app/play/page.tsx:43` (the `RNG_SEED` constant)
- Possibly a new helper `lib/play-seed.ts` if the seed-and-display
  pattern grows.

**Acceptance criteria:**
- [ ] Two consecutive hot-seat sessions deal different hands.
- [ ] Test suite stays green (`pnpm test` — none of the unit/e2e
      tests should depend on `app/play/page.tsx`'s seed because
      they construct their own RNGs).
- [ ] The seed is observable somewhere (console.log or query-param)
      so an interesting session is reproducible.
- [ ] Hot-seat continues to work multiplayer-blind (no Supabase
      dependency introduced).

**References:**
- `app/play/page.tsx:43`
- User's freeform finding (this playtest, item #7).

---

## Summary

| # | Title | Triage | Severity |
|---|---|---|---|
| 1 | sign-picker readability | NEW | Significant |
| 2 | blessing screen redesign | NEW | Significant |
| 3 | Sefirah transliteration labels | NEW | Significant |
| 4 | in-game Tree halos / breath | EXTENDS README | Significant |
| 5 | fit Tree+hand without scroll | NEW | Significant |
| 6 | drag-to-play / drag-to-trash | NEW | Significant |
| 7 | path-light-on-hover always | EXTENDS #312 | Minor |
| 8 | hot-seat RNG seed should vary by session | NEW | Minor |

**User finding #6 (Sefirah click strands player) — verified during this
session as already fixed by closed #384 / PR #395 / commit `8360841`. No
ticket needed.**

**Plus the README's existing 7 tickets** (lobby atmosphere; sign-picker
constellation; home CTA portal; blessing per-Sefirah halo; codex avatar
cross-ref; screenshots-spec phase-order fix; codex hex-vs-token).

**Total: 15 tickets potentially to file.**

Recommended priority order for filing:

1. **#3** — small change, quick win, unlocks the user's most repeated
   request (Hebrew transliteration consistency).
2. **#8** — one-line fix, makes hot-seat actually replayable.
3. **#4 + #7** — reuse the existing `boxShadow.glow.<sefirah>` token;
   single feature push.
4. **#5 + #6** — these may want to ship together; the dock-magnify
   hand and the drag-to-play interactions both touch `Hand.tsx` and
   `TreeBoard.tsx` and have shared design decisions (drop-zone
   semantics, hover semantics).
5. **#1 + #2** — the readability passes; #2 is the larger one.

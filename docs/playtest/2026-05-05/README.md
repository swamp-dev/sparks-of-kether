# Playtest — 2026-05-05

> **Note:** these findings are from 2026-05-05 and may have been fixed since.

**Operator:** Claude (session start: `2026-05-05T18:36:38-04:00`).
**Build:** `398dfd7` on `main` (post-merge of #294 avatars proofread).
**Coverage:** scripted anchors (54 PNGs across 22 routes × 3 viewports via
`pnpm screenshots`) + corrected play-path captures (12 PNGs × 4 anchors via
`e2e/playtest-session.spec.ts`).
**Skipped:** multiplayer paths (off by default — needs second browser
context + `.env.local`); `/demo/final-threshold` (not in
`screenshots.review.spec.ts` `routes` table — captured via separate path
in `final-threshold.spec.ts`); themed 404 page (no canonical anchor in
the review spec — would need a separate route entry).

---

## Verdict

**Ship-with-followups.** The current main delivers on its central promise
on every hero moment — the home page reads as "opening a leather book on a
velvet table," the sign picker is character creation as theatre, the
encounter modal earns its drama, the codex pages land scholarly. The
weakest screen by a wide margin is the **lobby**: top ¼ has content,
bottom ¾ is empty navy — the moment between sign-pick and play that
should make players feel the gathering is bureaucratic. Beyond that, one
real bug surfaced (`screenshots.review.spec.ts`'s `walkToPlayScreen`
walks the pre-#255 phase order and times out, breaking 9 of 63 captures
in CI) and several feel-and-delight notes accumulate around motion
landings that are present but shy.

The "magical, cooperative, deeply educational" promise from Epic #310 is
landing — what's left is finishing-pass polish, not foundational work.

---

## Per-screen scores

Rubric: V (Visual impact) / F (Fun) / T (Token consistency) / D (Information
density), each 1–5 per `design/ui-review.md`. `–` = N/A for the axis.

### Hero moments

| Screen | V | F | T | D | Notes |
|---|---|---|---|---|---|
| Home `/` (`home-desktop.png`) | 4 | 4 | 5 | 4 | Tree halo is the hero. Subtitle reads as poetry. CTA is a flat gold pill — could glow as a portal, not a button. Atmosphere substrate appears flat at static capture. |
| Sign picker `/play` post-load (`play-sign-picker-desktop.png`) | 5 | 5 | 5 | 5 | Carousel center-stage / dim-wings pattern. Aries red sigil with glow, ruler planet glyph, Hebrew letter, stat tilts as visual weights, mini Emperor card, Soul Door chips. Strongest hero moment in the build. **Constellation art behind the sign (per #314 acceptance) is missing — center stage is dark.** |
| Sefirot Blessing step 1 (`play-ritual-step1-desktop.png`) | 4 | 4 | 5 | 4 | Crown circle + Hebrew + quote + explanation + "STAT: UNITY" + Roll 3d6 + skip link + 10-row blessing ledger below. Subtle: the white Crown circle is bare; halo could carry more weight as the ceremony's first step. |
| Lobby (`play-lobby-desktop.png`) | 2 | 2 | 4 | **1** | Two player rows + Begin button at top quarter; bottom three-quarters is empty navy. Per `screenshots-review-2026-04.md` § "recurring problems #2" — sparse-layout black void. **Significant feel issue.** |
| Play screen mid-game (`play-mid-game-desktop.png`) | 4 | 4 | 5 | 4 | Tree on left, stat sheet + meters + Shells right, hand bottom. Dense but well-organized. The Tree breathes per #312 (motion not visible in static capture). |
| Encounter modal — basic (`demo-challenge-desktop.png`) | 4 | 4 | 5 | 4 | Gevurah-red framing throughout. d20 roll button has presence (red glow ring). Avatar plate placeholder (Hebrew letter on textured plate) per #315 spec. |
| Encounter modal — Soul Door variant (`demo-challenge-soul-door-desktop.png`) | 5 | 5 | 5 | 5 | This is when the sign picker pays off. "I'm ready, Ares. Tell me where to draw the line and I'll hold it." Avatar voice prompt + Soul Door banner + "♈ Your Star opens this gate" lower-DC payoff. Earns the dramatic frame promise of #315. |
| Codex index `/codex` (`codex-desktop.png`) | 4 | 3 | 5 | 5 | Three-column layout (10 Sefirot / 22 Major Arcana / 22 Paths). Each tile shows English + Hebrew + path number. Scholarly browse surface. Fun rated low because this is study, not play — but the layout is itself fun-by-association. |
| Sefirah detail `/sefirah/tiferet` (`sefirah-tiferet-desktop.png`) | 4 | – | 4 | 4 | Sefaria-style two-column, gold accent header. **`Color #ffd700` rendered as raw hex in the data table** — visible to the user, a token-consistency leak. Otherwise clean. No related-content cross-reference (e.g. Apollo as Tiferet's avatar). |
| About `/about` (`about-desktop.png`) | 4 | 4 | 4 | 4 | Long-form story-down: hero card → prose → gameplay filmstrip → Major Arcana grid → CTAs. Strong closer with the 22-card grid. Hero "Sparks of Kether" subtitle small relative to home; gallery thumbs hard to read at scale. |

### Mobile hero checks

| Screen | V | F | T | D | Notes |
|---|---|---|---|---|---|
| Home mobile (`home-mobile.png`) | 4 | 4 | 5 | 4 | Vertical stack lands well. Tree centered slightly smaller. |
| Sign picker mobile (`play-sign-picker-mobile.png`) | 5 | 5 | 5 | 5 | Single-sign full-screen view per #314 — the right responsive call. Stat tilts in 2×2 grid. Carousel arrows centered below sign card. Excellent mobile design. |
| Play mid-game mobile (`play-mid-game-mobile.png`) | 4 | 4 | 5 | 3 | Mobile crops in mid-game; not scored deeply here without driving touch interactions. |

### Demo / reference routes (lower priority)

| Screen | V | F | T | D | Notes |
|---|---|---|---|---|---|
| `/demo/cards` | 4 | 4 | 5 | 4 | Major Arcana grid renders all 22. |
| `/demo/tree` | 4 | – | 5 | 3 | Tree of Life rendering reference. Wide letterboxing — content fills <50% width. |
| `/demo/shell-panel` | 4 | 4 | 5 | 5 | Shell sigils with dormant/active/banished states (per #317). |
| `/demo/meters` | 3 | – | 5 | 1 | Tiny widget on a tall canvas — sparse-layout problem (also flagged in `screenshots-review-2026-04.md`). |
| `/demo/icons` | 4 | – | 5 | 2 | Icon grid; 50% bottom void per the prior review. |
| `/demo/stat-sheet` | 4 | – | 5 | 2 | Stat sheet; 65% right void. |
| `/demo/tokens` | 5 | – | 5 | 4 | Comprehensive token reference. |
| `/demo/hand` | 4 | 4 | 5 | 3 | Hand fan with sample cards. |
| `/demo/ritual` | 4 | 4 | 5 | 4 | Single-step blessing ritual. |
| `/demo/challenge` | (scored above) | | | | |
| `/tokens` | 4 | – | 5 | 4 | Public token-reference page. |
| `/arcana/13` | 4 | – | 5 | 4 | Death card detail page. |
| `/path/22` | 4 | – | 5 | 4 | Path 22 (Justice) detail page. |

---

## Bug findings

1. **Significant — `e2e/screenshots.review.spec.ts:101` walks the pre-#255 phase order, breaks 9/63 captures.**
   - **Screen:** any `play*` screenshot job in CI.
   - **What's wrong:** `walkToPlayScreen()` clicks `Skip — roll all remaining` first, expecting the BlessingRitual. After #255 (Voices Epic T4) the phase order is `sign(p1) → ritual(p1) → sign(p2) → ritual(p2) → lobby → play`, so `/play` lands on the sign picker. The Skip-roll click never finds its target and the test times out at 30s.
   - **Repro:** `pnpm screenshots` from origin/main HEAD; observe 9 failures across `play`, `play-sign-picker`, `play-mid-game` × 3 viewports. Page snapshot in `test-results/.../error-context.md` confirms "Player 1 — Choose Sign" heading at the timeout.
   - **Suggested ticket title:** `fix(e2e): screenshots.review walkToPlayScreen — update for post-#255 sign-then-ritual phase order`.

2. **Minor — Sefirah codex page leaks raw hex.**
   - **Screen:** `/sefirah/tiferet` (`sefirah-tiferet-desktop.png`); presumably all 10 Sefirah pages.
   - **What's wrong:** the "Meaning & role" data table renders `Color #ffd700` as the literal hex string with a color swatch. Hand-coded hex in user-visible content is the exact signal the V/F/T/D rubric's T axis penalizes — even though the color value is correct, the rest of the project uses tokens by name, so this reads inconsistent.
   - **Repro:** visit `/sefirah/<name>` for any Sefirah; observe the Color row in the meta table.
   - **Suggested ticket title:** `fix(codex): Sefirah detail page — display color via Tailwind token name + swatch, not raw hex`.

No critical findings.

---

## Feel-and-delight findings

1. **Lobby is the moment between two hero beats and currently lands flat.**
   - **Beat:** `play-lobby-desktop.png` — after both players have picked sign + completed ritual, before Begin.
   - **What was missing:** the lobby is the *gathering of the ascent party.* Today the player rows + Begin button fill ~25% of the viewport and the rest is empty navy. No atmosphere treatment, no faint Tree silhouette, no subtitle quote, no per-player glow gathering. The transition from "I picked Aries with the constellation rotating" to "I press Begin into a black void" undercuts the theatre that just happened.
   - **What would make it land:** a faint Tree-of-Life silhouette behind the player rows (low opacity, breathing); a one-line subtitle quote ("Two seekers. One Tree. The light ascends together."); each player's row could have a faint halo in their sign color; the Begin button could glow harder as both players ready (a "lights coming on" beat).
   - **Reference:** `design/screens.md § Lobby`; `design/motion.md § halos & breathing`; the home page's three-column block already has the tone — the lobby could borrow that style.

2. **Sign picker missing constellation art per #314 acceptance.**
   - **Beat:** sign picker center stage (`play-sign-picker-desktop.png`).
   - **What was missing:** #314's spec said "Large constellation drawing as faint background art (SVG; one per sign — can be procedurally drawn from real star coordinates, or a stylized line-art per sign). Slow rotation or twinkle." The center stage today is dark — the Aries sigil sits on plain navy. The constellation was either not implemented or got dropped.
   - **What would make it land:** an SVG constellation behind each focused sign at very low opacity (~10–15%), slowly rotating or twinkling (animation-paused under `prefers-reduced-motion`). For Aries: the Ram constellation. For Pisces: the two fish line.
   - **Reference:** issue #314 § Scope #2; `data/zodiac-constellations.ts` was named in the ticket files list — verify whether it shipped or is still pending.

3. **"Begin the ascent" CTA on home page reads as button, not portal.**
   - **Beat:** home page primary CTA (`home-desktop.png`).
   - **What was missing:** the home is the recruitment moment. The CTA is a flat gold pill — clear, but it doesn't promise journey. A static "Begin the ascent" pill on a calm Tree backdrop could equally mean "subscribe to newsletter" — no visual indication that pressing it opens a portal.
   - **What would make it land:** a focus state with a stronger glow halo (Tiferet token, gold, larger radius); on hover/focus, a subtle Tree-light surge animation (one path lights from Malkuth toward Kether); on click, a brief expand-from-button transition into the entry-options view rather than a hard nav.
   - **Reference:** issue #313 § Scope #1 ("A single primary portal button (Begin the ascent)..."); `design/motion.md § ease-emerge` for the click transition.

4. **Crown blessing first-step lacks halo weight.**
   - **Beat:** `play-ritual-step1-desktop.png` — STEP 1 OF 10 / Crown / Hebrew letter / "Roll 3d6".
   - **What was missing:** Crown / Kether is the source of the Tree — the most metaphysically loaded Sefirah. Today it renders as a plain white circle with the Hebrew letter, no halo, no glow. The visual doesn't carry the weight of "Receive your portion of Unity — the silence beneath every voice."
   - **What would make it land:** a Tiferet-gold halo at low opacity around the Crown circle, breathing slowly; perhaps a hint of radial gradient in the substrate behind the icon. Each Sefirah's blessing step could pulse the corresponding Sefirah color so step 6 (Tiferet) feels different from step 1 (Crown).
   - **Reference:** `design/motion.md § halo scale`; `tailwind.config.ts § boxShadow.glow.<sefirah>`.

5. **Codex Sefirah page has no cross-reference to its avatar.**
   - **Beat:** `sefirah-tiferet-desktop.png`.
   - **What was missing:** the codex page lists "Pillar / Planet / Color / Body / Stat" but not "Avatar / Voice." Per #276 each Sefirah has an associated mythological avatar (Tiferet → Apollo). The educational hook of seeing Apollo's verdict copy referenced from the Sefirah page would close the loop between the codex and the encounter system.
   - **What would make it land:** a "Voice" row in the meta table linking to a future `/avatar/apollo` page (or inlined: a quote-and-attribution like "Apollo speaks here: 'Aligned. The chord between us played itself.'"); a secondary "See in encounter" link to `/demo/challenge?sefirah=tiferet` if such a route exists.
   - **Reference:** `design/avatars.md § 1` (avatar mapping table); `design/avatars.md § 7.6` (Apollo voice spec).

6. **(observation, not a finding) Sign picker mobile is a quiet success.**
   - **Beat:** `play-sign-picker-mobile.png`.
   - **What worked:** the carousel collapses to single-sign full-screen on mobile; stat tilts go from horizontal to a 2×2 grid; arrows center below the card; everything stays legible. This is responsive-as-design, not responsive-as-afterthought.
   - **Reference:** noted as a positive baseline so future mobile work can match the bar.

---

## Suggested follow-ups

**Bug fixes** (in severity order):

1. `fix(e2e): screenshots.review walkToPlayScreen — update for post-#255 sign-then-ritual phase order`. **Significant.** Unblocks the canonical capture spec.
2. `fix(codex): Sefirah detail page — display color via Tailwind token name + swatch, not raw hex`. **Minor.**

**Feel and polish** (the feel-and-delight conversion list):

3. `feat(lobby): atmosphere treatment — Tree silhouette, quote, per-player glow, ready-up beat (refs #310)`. The largest-impact polish ticket on the list.
4. `feat(sign-picker): wire constellation background art per #314 acceptance § 2 — faint SVG, slow rotation, prefers-reduced-motion gate`. Verify whether `data/zodiac-constellations.ts` shipped; if so this is a wire-up, if not it's a content + wire-up.
5. `feat(home): Begin-the-ascent CTA — portal glow + Tree-light surge on focus, expand transition on click (refs #313)`.
6. `feat(blessing): per-Sefirah halo glow on each ritual step — Crown gold, Tiferet gold, etc., breathing per design/motion.md`.
7. `feat(codex): Sefirah detail page — Voice row linking the avatar (refs #276)`.

**Deferred / out-of-scope**:

- Multiplayer presence layer not exercised in this run — covered by #322 (closed) but a multiplayer-mode playtest is a separate runbook entry. Note in the `playtest` skill's "out of scope" section.
- `/demo/meters`, `/demo/icons`, `/demo/stat-sheet` sparse-layout voids — already flagged in `design/screenshots-review-2026-04.md` § "recurring problems #2" with verdict `Recrop`. Don't refile; the existing audit covers it.
- Themed 404 visual not captured — `screenshots.review.spec.ts` `routes` table doesn't include `/no-such-route`. Coverage gap; could be added in the same ticket as #1 above.
- Final Threshold mid-ritual not captured — `e2e/final-threshold.spec.ts` exists and exercises the demo route, but `screenshots.review.spec.ts` doesn't pull it in. Coverage gap; could be added in the same ticket.

**Total: 7 proposed tickets (2 bugs, 5 polish, 0 deferred-as-tickets).**

---

## Coverage notes for the next playtest

- The canonical `screenshots.review.spec.ts` `routes` table should add: `final-threshold`, `not-found`, `play-encounter-pass`, `play-encounter-fail`, `play-final-threshold-mid-ritual`. Each needs a `setup(page)` hook to drive the route to the evocative state. Filing a coverage-extension ticket would let subsequent `/playtest` runs find more.
- Multiplayer playtest pass is currently a known gap. Either add a `--multiplayer` arg to the skill (drives a second BrowserContext via Playwright, exercises Realtime presence per #322) or surface it as a follow-up sub-skill.
- The `e2e/playtest-session.spec.ts` written in this session is a one-off — delete after this run lands, or absorb its corrected `walkToLobby` into the canonical spec as part of finding #1's fix.

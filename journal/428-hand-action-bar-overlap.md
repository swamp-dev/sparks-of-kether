# Journal — #428: Hand fan and action bar overlap at desktop widths

Append-only. Never edit or delete past entries. One entry per `git push`
on this branch.

---

## 2027-01-02T07:08:54-05:00 — push 1: action bar moves above the Tree

**Pushed:** The action bar block in `PlayScreen.tsx` now leads the Tree
column instead of following it. The Tree's lg+ height budget goes from
`100vh-120px` to `100vh-164px`. New `e2e/hand-action-bar.spec.ts`
compares the bar's box with the fan and every card slot at 1440x900 and
1280x800, at rest and with a card hovered. A unit test pins the document
order. `play-mid-game` desktop and tablet baselines regenerated.
**Why:** The floating hand is fixed to the viewport's bottom edge, the
band the bar also used: card names showed through the bar at rest, and
the bar's text crossed the raised cards (permanent under reduced motion).
**Notes:**
- The Tree loses 44 px of height at lg+ (780 to 736 px at 1440x900). That
  is the cost of ending the Tree above the hand's 72 px peek now that the
  bar no longer pads the bottom. The decider's stop rule was about 50 px.
- The bar is 62 px at lg+ (`lg:py-2`, buttons `min-h-11`). The 164 px
  budget counts on it staying one row; a taller bar pushes Malkuth under
  the peek.
- The bar's `z-40` and `pointer-events-none` workaround is gone: nothing
  overlaps it now.
- Not changed: the post-Meditate callout and the Hestia line still follow
  the Tree, so they still sit in the hand's band. Out of this ticket's
  scope (bar only); the hand's own geometry is untouched (#355).
- `pnpm e2e:ci hand-action-bar` ran the whole suite: Playwright matches
  the filter against the full file path, and the worktree directory is
  named `sok-428-hand-action-bar-overlap`. Use `-g <title>` with
  `--update-snapshots` so only the intended baselines are rewritten.
**Commit(s):** `b09ddef..dfe77e3`

## 2027-01-02T07:27:40-05:00 — push 1, continued: fixes from the first review

**Pushed:** Same push as the entry above (nothing had been pushed yet).
`GameEventToast` takes `belowActionBar`; the play screen sets it, so the
peer toast starts at 6.25rem from md up. The bar's button group is
`shrink-0`. The e2e spec also asserts that the bar has a real size and
that the Tree ends above the resting fan. `design/tutorial-and-hints.md`
no longer names a z-index for the bar.
**Why:** code-reviewer's first pass said fix: the toast's `top-4` band is
where the bar now sits, so a peer event printed across the turn
indicator, the same kind of defect this ticket removes.
**Notes:**
- Correction to the entry above: the post-Meditate callout is not
  "unchanged". With the bar gone from below the Tree it starts about
  44 px higher (about y = 738 at 1280x800) and its left part sits under
  the cards at rest. Noted on #355; not fixed here.
- Not taken from the review: moving `walkToPlayScreen` to
  `e2e/helpers/`. Three specs carry their own copy on purpose (see the
  comment in `e2e/visual-regression.spec.ts`); a shared helper is its
  own change.
- Still possible: the crown-waiting line can wrap and make the bar about
  12 px taller, which puts Malkuth's tokens just under the peek while a
  player waits at the Crown.
- The first full `pnpm ci:local` failed at `supabase start` (Docker
  prune race, containers gone mid-start). Every worktree shares the one
  local Supabase project name, so two sessions running the integration
  stage at once stop each other's stack.
**Commit(s):** `c00eeb5..f370e9f`

## 2027-01-02T07:41:16-05:00 — push 1, continued: the toast fix did not apply

**Pushed:** Same push as the entries above. `GameEventToast` picks
between two whole class strings. Its tests and the play-screen layout
test compare whole class tokens.
**Why:** code-reviewer's second pass said fix. The entry above is wrong
where it says the toast starts at 6.25rem: the class string was
`justify-center${belowActionBar ? ' md:top-[6.25rem]' : ''}`, and
`prettier-plugin-tailwindcss` trimmed the fragment's leading space on
format. The result was one token, `justify-centermd:top-[6.25rem]`, so
the toast kept `top-4` and lost its centring on every layout, phones
included.
**Notes:**
- Never splice a class fragment onto a template with a leading space in
  this repo; the formatter removes it. Use whole literals.
- The first tests matched `/md:top-\[6\.25rem\]/` against the class
  attribute, which also matches inside the fused token. Assert
  `classList` members.
- The toast's position under a real peer event is not rendered in any
  test: it needs a second client. The check is the class tokens plus
  arithmetic (100 px against a bar that ends at 94 px below lg and at
  78 px from lg).
**Commit(s):** `af839f4..447adc1`

## 2027-01-02T07:54:13-05:00 — push 1, continued: third review says ship

**Pushed:** Same push as the entries above. `design/tutorial-and-hints.md`
no longer says `[data-action-bar]` "must be added": this branch adds it.
**Why:** code-reviewer's third pass said ship with four minors; this is
the one that fits here.
**Notes:**
- Not in the entries above: at tablet portrait (768x1024) the Tree now
  starts about 86 px lower, so Malkuth, where every player starts, is
  below the fold behind the cards on first load. Before, its top showed
  above the fan, but the whole bar, Meditate included, was under the
  cards. The page scrolls. The e2e spec checks `tree.bottom <= fan.top`
  only at the two desktop widths.
- The 12 px figure for the crown-waiting line is the two-line case. The
  line joins every waiting name (up to 24 characters each), so three
  waiting players near 1024 wide could wrap to three or four lines,
  about 30 to 45 px, and put Malkuth under the resting fan. Estimated
  from the layout, not rendered.
- Both are noted on #355 (intake cap full, no new ticket).
**Commit(s):** this entry's commit

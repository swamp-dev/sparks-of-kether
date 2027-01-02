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

# Journal — #412: Plan and file tickets: skinnable tree

Append-only. Never edit or delete past entries. One entry per `git push`
on this branch.

---

## 2027-01-02T01:53:33-05:00 — push 1: the plan, corrected after review round 1

**Pushed:** `docs/plans/tree-skins.md`: how the board is drawn now, what
a tree skin may change, the tree section of a skin, the candidate skins
(classic, oak, Nordic, baobab and four others), how it shares a
mechanism with the card skins (#410), accessibility, nine open
questions for the owner, and the five filed tickets (#415–#419).
**Why:** #412 asks for the plan and its tickets. Docs only.
**Notes:**

- Review round 1 (`code-reviewer` and `docs-reviewer`) rejected the
  first draft: it described the board from memory in places. The board
  paints no ground rect (removed in #636), the layer order is paths,
  players, nodes, and there is no legal-move halo, only the card-lit
  one. Read `TreeBoard.tsx` by line before writing about it.
- `nodeFrame` and `motion` are reserved fields now: no ticket
  renders them, and an ornament outside a disc has almost no room.
- The card-lit halo is 2.46:1 against `void` today, under 3:1. The plan
  sets a fixed floor of 2:1. A floor at today's value (tried first,
  rejected in review round 2) fails even pure black, 2.42:1.
- Review round 2 also found that #416–#419 could close with the skin
  never registered or never reaching a board. Each now has a criterion
  that proves it.
- `.prettierignore` excludes `*.md`, so `pnpm format:check` (#412's
  fourth criterion) checks neither file in this diff.
- Ticket criteria written as `! grep` pass when the files are missing.
  #417 and #418 now test that the files exist first.
- #418 and #419 wait for the owner's answers to Q5 and Q7. That block
  is in their Dependencies text only; there is no label.
- `docs/plans/tarot-skins.md` (#410) decides the shared skin format.
  It arrived after round 2, on the orchestrator's word, and this plan
  and #415–#419 follow it: `TreeSkin` extends `SkinManifestBase`
  (#422), manifests in `data/skins/tree/`, layers in
  `public/skins/tree/<id>/`, licence files in `assets/skins/tree/<id>/`,
  no packs, and tree credits on `/about` from #417 on.
- Review round 3 rejected the alignment on three points, and the tarot
  plan merged (#430) before they were fixed, so they were checked
  against the merged text, not the draft. The merged plan has
  `validateSkinEnvelope(skin, shipsAssets)`: #415 calls it from
  `validateTreeSkin` and defines no envelope check of its own. `classic`
  ships no asset files, so it needs no `provenance.licenceFile`; the
  round-3 finding that asked for one no longer holds.
- A layer holds no raster texture: the #425 SVG check refuses `<image>`
  and every `href` but `#id`, `data:` URIs included.
- The envelope gained `culturalNote`. A skin that borrows from a
  tradition sets it; the sources and the owner's approval stay in the
  skin's `LICENSE.md`.
- #416 no longer asks for the pantheon provider's initial
  `localStorage` read. The tree skin provider starts from `classic` and
  reads the stored id after mount, as the card skin provider does.
- Review round 4 passed with minors, fixed here: the board also mounts
  in the online room, #417 needs #425 so the SVG rules are checked by a
  test and not by hope, and #416 and #418 each gained a criterion for a
  rule that was only in their Scope.
- The work crossed four sessions (context rotations after rounds 1 and
  2, and a new worker after round 3).

**Commit(s):** `6a81917`, `d546359`, `9fa7268`, `a88f369`, `469725d`, `52ada58`, `47956d8`

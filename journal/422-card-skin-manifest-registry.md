# Journal — #422: Card skin manifest format, registry and default Waite-Smith skin

Append-only. Never edit or delete past entries. One entry per `git push`
on this branch.

---

## 2027-01-02T03:18:18-05:00 — push 1: skin format, registry, default skin

**Pushed:** `data/skins/` (envelope and card skin types, `validateSkinEnvelope`, the card registry with `cardArtFor`, the `waite-smith` skin, the node-only `validateCardSkin`) and `ArcanumCard` reading its art from a skin. `rw-image-map.ts` and its test are deleted.
**Why:** draft 1 of #422, the base every later skin ticket and the tree skins (#415) build on.
**Notes:** The 22 `ArcanumCard` snapshots record React `useId` values, so any test that renders before them shifts every id and rewrites the whole file. The new component tests sit in a describe block after the snapshots; the snapshot file is untouched, which is the unit-level proof of "no visual change". `validateCardSkin` imports `node:fs`; only tests import it, and `pnpm build` is the check that the registry stays browser-safe. The two plan docs that still name `rw-image-map.ts` describe the state before this ticket and were left alone. code-reviewer pass 1 on df994ae: ship, four minors, all fixed before the push (a folder or an empty name counted as an existing file; `basePath` shape unchecked; a stale `rw-image-map.ts` mention in the pantheon image plan; the licence basis left out the scans). The final verdict and CI results are in the PR body: this entry is committed before them so the reviewed head is the pushed head.
**Commit(s):** `e45ec3b..df994ae`, the review-fix commits, and this entry

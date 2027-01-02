# Journal — #348: Player token at Yesod is hidden behind the Malkuth node

Append-only. Never edit or delete past entries. One entry per `git push`
on this branch.

---

## 2027-01-02T03:47:59-05:00 — push 1: tokens flank Yesod

**Pushed:** `tokenCentres` in `components/tree/TreeBoard.tsx`: the token
row stays below a node unless it would touch another node, in which case
the tokens stand left and right of the node at its own height. Today that
is only Yesod. Geometry tests for 1–6 tokens at every Sefirah, and for
Yesod's tokens against the rows under Hod and Netzach.
**Why:** a token at Yesod was centred on Malkuth's top edge (y 532) and
painted under it, because the player layer draws before the node layer.
**Notes:** the layout option was rejected: moving Malkuth down pushes its
own token row out of the 400x620 viewBox. `makeState` takes
`players` in its second argument; passing it in the first silently
renders one default player. No existing visual baseline shows a token at
Yesod.
**Commit(s):** `6460645..52beb7a`, plus this entry's commit

## 2027-01-02T03:57:32-05:00 — push 1 (same push): review minors

**Pushed:** `pointerEvents="none"` on the player layer; tests that pin
the Yesod placement (height, player order, floor/ceil split), the row
below every other Sefirah, and the click-through layer; `NODE_RADIUS`
imported in the test instead of redeclared.
**Why:** code-reviewer on `406f96f`: ship, three minors, all fixed here.
Flanked tokens lie over the Hod–Malkuth and Netzach–Malkuth path hit
lines (about 20 of 121 units each) and took the click.
**Notes:** nothing was pushed before this entry; both entries go out in
the first push.
**Commit(s):** `406f96f..HEAD`

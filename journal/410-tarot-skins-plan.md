# Journal — #410: Plan and file tickets: skinnable tarot cards

Append-only. Never edit or delete past entries. One entry per `git push`
on this branch.

---

## 2027-01-02T01:57:08-05:00 — push 1: plan document and filed tickets

**Pushed:** `docs/plans/tarot-skins.md`: current card rendering, the skin
format shared with the tree skins (#412), a deck survey, selection and
persistence, delivery, open questions, and the filed tickets #422–#426.
**Why:** #410, planning and ticket filing. No game code, no assets.
**Notes:** The deck survey came from a research subagent on 2027-01-02.
Gallica, the British Museum, the Morgan, Yale and EUR-Lex refused
automated fetches, so every status rests on Wikimedia Commons tags and
BnF catalogue notices; #424 re-verifies per file before any download.
The BnF asks a fee for commercial reuse of its scans: that is Q1 for the
owner and blocks #424. The tree plan (#412) filed #415–#419 with
`data/tree-skins/` paths before this plan fixed `data/skins/<kind>/`;
the orchestrator was told.
**Commit(s):** `845eb2d`

---

## 2027-01-02T02:07:00-05:00 — push 1 (continued): review round 1 fixes

**Pushed:** the plan revised after the first review round (code-reviewer
and docs-reviewer both asked for fixes), in the same first push as the
entry above.
**Why:** #410. The first draft said #372 had already accepted the BnF's
terms; #372's art is not a BnF scan, so that was wrong. Q1 now separates
the copyright basis from the BnF's condition, and the envelope records
such a condition in `provenance.holderTerms`.
**Notes:** Noblet moved to the caveat table (154 views, completeness not
verified) and Della Rocca to Excluded (life + 70 not shown). The card
skin provider must read `localStorage` in an effect, not in the lazy
initializer the pantheon provider uses: React keeps a mismatched
server-rendered `<image href>` during hydration. Each new skin changes
the `about` baselines once #426 lands, so #424 now depends on #426. The
envelope field stays `name`: the tree tickets already use it. The bodies
of #422–#426 were updated to match. This session resumed from a handoff;
round-1 reviewers were not reachable, so round 2 uses new reviewers.
**Commit(s):** `2646c83`

---

## 2027-01-02T02:11:05-05:00 — push 1 (continued): review round 2 fixes

**Pushed:** a second revision of the plan, still before the first push.
**Why:** #410. Round 2 found that #424 could not meet its own baseline
criterion (it rewrites the `/demo/cards` intro text, which is on a
visual-regression route), and that Q1's recommendation contradicted the
pantheon plan's question 2 without saying so.
**Notes:** The envelope now has a shared `validateSkinEnvelope` and an
optional `licenceFile`: the tree's token-only `classic` skin (#415)
ships no files. A phone player cannot open settings during play
(`PlayScreen` hides the button), so the card skin is picked on the
setup screens. #416 asks for the pantheon-style "SSR-safe initial read"
that this plan rejects for cards; the orchestrator was told. Bodies of
#422–#425 were updated.
**Commit(s):** `a64c302`

---

## 2027-01-02T02:26:47-05:00 — push 1: review round 3 fixes and the retry round

**Pushed:** the plan, with the envelope validator's signature named and a
table of where a player can pick a card skin. First push of the branch.
**Why:** #410. Round 3 found that the plan and #423 sent a phone player
to "the setup screens", which exist with a settings button only in
hot-seat play. A second worker session continued the branch after the
first attempt ended at three rejected rounds.
**Notes:** Corrects the round-2 note above: a phone player in an online
room has no picker in the room (`PlayScreen` hides the button on the
phone layout; the room pages add none). A choice made on `/play` in the
same browser still applies. No ticket is filed for the missing button:
the pantheon setting has the same gap, and it is a layout decision.
`validateSkinEnvelope(skin, shipsAssets)` takes the envelope type and a
flag, because a validator that reads no files cannot see whether a skin
ships any. The retry round (code-reviewer, docs-reviewer) said ship with
minors, all fixed here: #424 now also depends on #423, #426 links the
source only when `sourceUrl` is set, and two repeated passages in the
plan were cut. Bodies of #422, #423, #424 and #426 were updated.
**Commit(s):** `9be9d8c`, and the commit that adds this entry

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

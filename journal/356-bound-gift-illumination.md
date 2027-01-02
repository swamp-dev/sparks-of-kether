# Journal — #356: bound the Illumination a gift can earn

Append-only. Never edit or delete past entries. One entry per `git push`
on this branch.

---

## 2027-01-02T08:34:02-05:00 — push 1: the rule PR (two bounds, docs, tests)

**Pushed:** `engine/gifts.ts` (`recordGift`, `moveGiftMark`,
`pruneGiftMarks`); `card-gifted` gains `rewarded`; the turn gift,
the over-cap accept and the Chesed Spark gift go through `recordGift`;
the Chesed-gate transfer marks the card; `endTurn` resets
`giftersThisTurn` and prunes stale marks; `design/mechanics.md`
§ Gifts and § Illumination vs. Separation.
**Why:** two players could pass a hand back and forth for about +3
Illumination a turn at no risk. The owner chose two bounds: only the
first gift a player makes in a turn is rewarded, and a regifted card
gives nothing.
**Notes:** `hand` is a list of arcanum numbers, so copies of one
Arcanum cannot be told apart. The gift mark is therefore a per-player
list (`giftedCards`), one entry per gifted copy, and the gifted copy
is taken to go first. Marks are pruned against the hand at seat
rotation and not at every burn or discard site; within one turn a mark
can outlive its card, which only ever denies a reward. The gift modal
half of the ticket is not in this PR (`PlayScreen.tsx` is held by
#355), so the PR says `Refs #356`.
**Commit(s):** `4aeb725..HEAD` of push 1 (tests, rule, docs, this entry, review minors)

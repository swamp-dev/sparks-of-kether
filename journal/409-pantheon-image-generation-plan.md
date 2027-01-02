# Journal — #409: Plan: pantheon image generation with the home server models

Append-only. Never edit or delete past entries. One entry per `git push`
on this branch.

---

## 2027-01-02T07:05:00+00:00 — push 1: the plan document

**Pushed:** `docs/plans/pantheon-image-generation.md`: surfaces and pantheons, models, pipeline, constraints, first slice with nine proposed tickets, twelve open questions.
**Why:** #409 is planning only. No image, no pipeline code, no ticket filed, no contact with the home server.
**Notes:**

- The ticket's premise that there is no pantheon art is half right: ten AI-generated Greco-Roman portraits ship under `public/portraits/`, with no model, prompt or seed on record. The plan treats that as a provenance gap to close.
- `reference/correspondences.md` and `reference/sefirot.md` hold no pantheon mapping. The locked mappings are `design/avatars.md` § 1 and `reference/pantheons/egyptian.md`. Norse and Hindu have none, and the plan says so.
- The model inventory is the model-archive manifest in the owner's Ansible repo, read on the workstation. Its own notes say no machine has a discrete GPU, so compute is the main open question. Strengths of each model are not recorded anywhere and are left to a bake-off.
- The plan leaves the server's hostname, paths and ports out: this repo is public.
- Card and tree art are deferred to the skin formats #410 and #412 are planning; their plan files did not exist yet.

**Commit(s):** the single docs commit on this branch

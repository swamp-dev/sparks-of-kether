# Plan: pantheon image generation with the home server models

Status: **plan only** (#409). Nothing here is built. No image was generated,
no pipeline code was written, no ticket was filed and the home server was not
contacted while writing it. Every fact about the models comes from the owner's
Ansible repo as checked out on the workstation on 2027-01-02; what that repo
does not say is listed under [Open questions](#open-questions-for-the-owner),
not guessed.

The short version:

- The only pantheon art the game has today is ten AI-generated Greco-Roman
  avatar portraits. Their model, prompt and seed were never recorded.
- Two pantheons have a locked deity mapping: Greco-Roman and Egyptian. No
  other pantheon can be illustrated until its mapping document exists.
- The model archive lists two image models whose recorded licence is
  Apache-2.0, one that is non-commercial, and one that was never fetched.
- **Neither the server nor the workstation has a discrete GPU.** The archive's own notes
  put image generation at "minutes per picture on CPU". That, not the choice
  of model, is the main cost question.
- Recommended first slice: the nine Egyptian avatar portraits that #33 already
  asks for, preceded by a small bake-off to pick the model and the look.

## Surfaces and pantheons

### Where the mappings live

The ticket asks for pantheons to be mapped through
`reference/correspondences.md` and `reference/sefirot.md`. Neither file has a
pantheon column: they map Sefirot to planet, colour, body and stat, letters to
astrology, and arcana to letters and paths. The deity mappings live elsewhere:

| Pantheon | Mapping source | Status |
| --- | --- | --- |
| Greco-Roman | `design/avatars.md` § 1 | Locked. Eight encounter avatars, Hestia as the Malkuth companion, no avatar for Kether. |
| Egyptian | `reference/pantheons/egyptian.md` § 1 | Locked. Amun, Isis, Ra, Horus, Osiris, Hathor, Thoth, Khonsu, and Bastet as the Malkuth companion. No avatar for Kether. |
| Norse | none | **No mapping.** Named only as a possible `PantheonId` in #7. |
| Hindu | none | **No mapping.** #7 holds a partial sketch (five Sefirot) marked "sketches, not locked". |
| Christian, Dionysian | none | **No mapping.** Same partial sketch in #7. |

A pantheon without a locked mapping document gets no images. Adding one is
design work with its own steps (`reference/pantheons/README.md` § Adding a new
pantheon), and for some pantheons it is the owner's decision first: see
[Constraints](#constraints). This plan does not invent correspondences.

Both locked tables put **no figure at Kether** ("the team becomes the
avatar"). Image generation keeps that: there is no Kether portrait in any
pantheon.

### Surfaces

| Surface | Art today | Pantheon-specific? | Verdict |
| --- | --- | --- | --- |
| Avatar portraits | `public/portraits/<name>/{large,small}.webp`, ten Greco-Roman figures. `AvatarPortrait` builds the path from the active pantheon's primary avatar name, lowercased, and falls back to `AvatarSilhouette` when the file is missing. Kether and Malkuth are excluded in code, so the Hestia file is never rendered and a Bastet file would not be. | Yes, by construction. | **First.** The wiring exists, the Egyptian gap is already ticketed (#33), and nine images are enough to judge a look. |
| Major Arcana cards | 22 public-domain Pam-A scans (#372), mapped in the default card skin, `data/skins/cards/waite-smith.ts`. | No. A pantheon-themed deck would be a new skin. | Later, and only through the card skin format #410 is planning. This plan defines no second format. |
| Sefirah nodes and the Tree | Drawn in code with the per-Sefirah colour tokens; no raster art. | Could be. | Later, through the tree skin format #412 is planning. |
| Shells | Drawn in code; no raster art. | No. Shells are not pantheon figures. | Optional, abstract only: see the Shell rule under Constraints. |
| Backgrounds | Layered CSS atmosphere (`docs/motion.md` § Substrate). | Could be. | Last. A raster background costs bytes on every screen and fights the motion layers; needs its own design pass. |

The image counts that follow from the locked mappings:

| Set | Images | Note |
| --- | --- | --- |
| Egyptian portraits | 9 | The set #33 lists: eight encounter avatars, plus Bastet, who is shown only once a Malkuth companion portrait is wired. |
| Greco-Roman portraits | 8 rendered, 10 on disk | Exist already, without a provenance record. Hestia is on disk but not rendered (Malkuth is excluded in code). Artemis is shipped but bound to no Sefirah (`assets/portraits/LICENSE.md`). |
| One card skin | 22 | Major Arcana only, which is all the game renders. |
| Shells | 10 | One per Sefirah. |

## Models

### Where the inventory comes from

The owner's Ansible repo keeps a **model archive**: open-weight models fetched
from the Hugging Face Hub at pinned commits onto the home server's storage
drive. The manifest is `model_archive_models` in
`home-server-ansible/inventory/group_vars/home_server/main.yml`; the design
notes are `.claude/context/model-archive.md` and
`roles/model_archive/templates/README.md.j2` in the same repo. Both were read
on the workstation, read-only. The manifest says of itself: "Revisions are
commit shas; licences are as the model cards state them."

Three limits on that source:

- The manifest says what the archive **tries** to fetch. What has arrived is
  in `INDEX.tsv` on the server, which this plan could not read.
- The licence strings are the owner's transcription of the model cards at the
  time the entry was added. Nobody re-read the licence text for this plan.
- The manifest records nothing about what a model is good at. The "Known"
  column below holds only what the manifest states or the repo name says.

### Image models in the manifest

| Model (Hugging Face id) | Pinned revision | Size | Licence as recorded | Fetched? | Known |
| --- | --- | --- | --- | --- | --- |
| `black-forest-labs/FLUX.2-klein-base-4B` | `a3b4f484` | 23.7 GB | Apache-2.0 | Enabled | Name says a 4B-parameter base (not distilled) model. Strengths not recorded. |
| `Tongyi-MAI/Z-Image-Turbo` | `f332072a` | 32.8 GB | Apache-2.0 | Enabled | Name says a turbo (few-step) model. Strengths not recorded. |
| `Qwen/Qwen-Image-2.1` | `d26bb612` | 33.1 GB | Qwen Research License (non-commercial) | Enabled | Strengths not recorded. |
| `stabilityai/stable-diffusion-3.5-large` | `ceddf0a7` | 71.6 GB | Stability AI Community License | **Not fetched**: gated, needs a Hugging Face token | Not available. |

The full 40-character revisions are in the manifest; the pipeline records the
full one (see [Pipeline](#pipeline)).

The manifest also lists video models (`Wan-AI/Wan2.2-TI2V-5B-Diffusers`,
Apache-2.0 as recorded; `Lightricks/LTX-2.3`, LTX-2 Community License as
recorded; and two that are not fetched). They are out of scope:
this plan is about still images.

### Licence terms for output that ships in a public repo

- **The two Apache-2.0 models are the candidates.** Apache-2.0 adds no
  condition on model output, subject to the licence read below. The pipeline
  still records the licence per image, and the first ticket re-reads the
  model card and licence file at the pinned revision before any output is
  committed (question 3).
- **`Qwen/Qwen-Image-2.1` is excluded.** The recorded licence is
  non-commercial. This repository is public and the game is deployed; whether
  that counts as commercial use is a legal reading this plan should not make,
  and an image that has to be pulled later is the #372 problem again.
- **`stable-diffusion-3.5-large` is excluded** because it is not in the
  archive. Fetching it means a Hugging Face token in the vault and a change to
  the archive role; its licence also carries conditions that would need
  reading first.
- **The output itself.** `assets/portraits/LICENSE.md` already sets the
  project's position for AI-generated art: treated as CC0, all rights waived.
  New generated images keep that position (question 7).

### What can run, and where

From the archive's README template, in the owner's words: "No machine here has
a discrete GPU, so everything runs on CPU and RAM (about 30 GB on both the
server and the workstation)", and for the image category: "Minutes per picture
on CPU" with "12 to 24 GB VRAM to be practical". The same file names the
loaders: ComfyUI or the `diffusers` library, and folders with a
`model_index.json` load with `diffusers` as they are.

Unknown, and not guessed here: whether either candidate has ever been loaded
on these machines, how many minutes "minutes" is, and whether a 23 to 33 GB
repo fits in about 30 GB of RAM without a lower-precision load. All three come under
question 13, answered by the bake-off in the first slice, not by this
document. What each model is good at is the same question.

### One tool that is not a model here

The current portraits have a transparent background. Whatever removes the
background from a generated image is a second tool with its own licence, and
none is in the archive's image category. See question 9.

## Pipeline

This describes the shape. The code is a later ticket.

### Source of truth

Three things are kept in the repo, in text, reviewed like code:

1. **A style guide**: one document per look, with the fixed part of every
   prompt (medium, palette, framing, lighting, background), the things a
   prompt must never contain, and a version number. The per-Sefirah colour
   tokens are the palette source, so a figure sits in its Sefirah's colour.
2. **A subject list per pantheon**: one entry per image with the Sefirah, the
   avatar name exactly as the mapping document spells it, and the attributes
   to show. Each attribute cites the section of the mapping document it comes
   from. An attribute with no citation is not added.
3. **A manifest** with one record per accepted image (below).

The final prompt is assembled from 1 and 2 by the script, never typed by
hand, so two images in one set cannot drift apart in style.

The repo has precedents to follow for layout: `scripts/voice/` (config file,
generator, manifest builder, drift check) and `scripts/music/`. The image
pipeline should sit beside them as `scripts/art/`, not invent a new shape.

### Seeds and reproducibility

Each candidate records its seed and every setting that changes the result:
model id and full revision, loader library and version, scheduler, step
count, guidance, width and height, precision, and whether it ran on CPU or
GPU.

What that buys is honest to state. The same record on the same machine and
library version should give the same image. Across hardware or library
versions it usually gives a near copy, not the same bytes. So the **accepted
file is the artefact**, identified by its SHA-256, and the record is the
recipe for a close regeneration plus the proof of where the image came from.

### Sizes and formats

For portraits the existing contract stays, because `AvatarPortrait` and its
crop depend on it:

- 16:9, figure centred, transparent background.
- Shipped as `large.webp` at 1024×576 and `small.webp` at 480×270, derived
  with the `ffmpeg` recipe in `assets/portraits/LICENSE.md`.

The current sources are 3840×2160. Generating at that size on a CPU is not
realistic; the pipeline generates at the model's native size near 16:9 (about
one megapixel) and derives both runtime files from it. Whether 1024 pixels
wide is sharp enough on a high-density screen is judged at the bake-off.

Sizes for cards and tree art are set by the skin formats from #410 and #412.

### Where files live

| What | Where | In git? |
| --- | --- | --- |
| Style guide, subject lists, manifest | with the pipeline, under `scripts/art/` and `assets/` as the pipeline ticket decides | Yes |
| Runtime portraits | `public/portraits/<name>/{large,small}.webp`, as today | Yes |
| Runtime card and tree art | wherever the #410 and #412 skin formats put a skin's assets | Yes |
| Licence and provenance summary | `assets/portraits/LICENSE.md`, extended per set | Yes |
| Full-size source images and rejected candidates | outside the repo | No: see question 8 |

The portrait sources are gitignored today (`greek_gods/`), so no copy of the
originals is in git. #372 went the other way for the card scans and
committed the sources, because their hashes are the provenance. For generated
images the manifest's SHA-256 does that job without the bytes.

### Review and acceptance

1. The script renders a fixed number of candidates per subject (four seeds is
   a reasonable start) and writes one contact sheet per subject.
2. The owner picks one per subject, or rejects the batch and the style guide
   or subject entry is changed. An agent may shortlist; it does not accept.
3. The accepted image is post-processed, its manifest record is written with
   who accepted it and when, and the runtime files are committed.
4. The PR shows each new image in place. If a visual-regression baseline
   covers the screen, it is regenerated in the same PR as `CLAUDE.md`
   describes. (`/demo/challenge` captures the Ares portrait, so replacing that portrait
   means new `demo-challenge` baselines at every viewport.)

### Manifest record

One record per accepted image:

| Field | Content |
| --- | --- |
| `id`, `path` | Pantheon, surface, subject; the runtime files it produced |
| `subject` | Sefirah, avatar name, and the mapping document section it follows |
| `model` | Hugging Face id, full commit, licence as recorded, date the licence was last read |
| `prompt` | Final prompt and negative prompt, plus the style-guide version |
| `settings` | Seed, steps, guidance, scheduler, size, precision, device, loader and version |
| `source_sha256` | Hash of the full-size accepted image |
| `post` | Each step after generation: background removal tool and version, resize recipe |
| `accepted_by`, `accepted_at` | The human who chose it |
| `output_licence` | CC0 waiver, per `assets/portraits/LICENSE.md` |
| `history` | Earlier records for the same `id` |

A test in the pipeline ticket fails when a generated image ships without a
record, or when a record names a model outside the allowed list.

### Recording a regeneration

A regeneration never overwrites silently. The old record moves into
`history` with the reason (style change, defect, model change), a new record
takes its place, and the journal entry for that push names the images that
changed. The runtime path stays the same, so nothing else in the game moves.

### Where the job runs

Not in CI, and not on a developer's request from this repo. The script reads
the model from a local folder with `HF_HUB_OFFLINE=1`, as the archive's notes
advise, after `sha256sum -c --quiet SHA256SUMS` passes in that folder, which
the archive's rules require before a copy is used. It never enables
`trust_remote_code`. Who starts it, and on
which machine, is the owner's decision (questions 1 and 5). Agents working in
this repo do not connect to the home server.

## Constraints

### Provenance and licence per image

The lesson of #372 is that art with no recorded source had to be removed. The
ten portraits shipped today repeat it in a smaller way: `LICENSE.md` says "an
AI image model" and records no model, prompt or seed. From here on, no
generated image is committed without its manifest record, and a model whose
licence has not been read at the pinned revision is not used.

Prompts never name an artist, living or dead, or a studio, franchise or
product, and never ask for "the style of" anything protected. The style guide
describes the look in its own words.

### Shells

`design/shells.md` § Naming rule: Shells are referred to descriptively only
("Shell of Chesed", "Shadow of Yesod"), never by the traditional proper names,
because they are "impersonal pressures", "not named intelligences". For
images that means:

- No traditional name in any prompt, file name, manifest field, alt text or
  commit message. Files are named by Sefirah: `shell-of-chesed`.
- No figure. A Shell image is abstract: the inversion keyword from
  `reference/correspondences.md` § 5 shown as texture, fracture or weight, not
  as a creature or a face. A generated demon gives the force exactly the seat
  at the table the design refuses it.
- Shell art belongs to no pantheon and does not change with the pantheon
  setting.

### Hebrew and other lettering

Image models draw letters badly and confidently. No generated image contains
Hebrew letters, divine names, hieroglyphs presented as readable text, or any
other writing. Letters stay typeset (`docs/typography.md`). A candidate that
comes back with lettering in it is rejected.

### Living religious traditions

The game is built on Kabbalah, a living Jewish tradition, and gives Kether no
figure (`design/avatars.md` § 1). The pantheons differ in how much more care they need:

| Pantheon | Position | Who decides |
| --- | --- | --- |
| Greco-Roman | Ancient, widely depicted for millennia. Small modern revival communities exist. Figures are shown with dignity, not as jokes or pin-ups. | Already decided: shipped. |
| Egyptian | Same position. Mapping locked. | Already decided: #33. |
| Norse | Practised today (Ásatrú and related groups). Its symbols have also been taken up by extremist movements, so runes and certain emblems need an explicit exclusion list. No mapping exists. | **Owner.** |
| Hindu | A living religion with around a billion adherents, and its own rules for how deities are shown. A generated image of a deity can give real offence. No locked mapping exists. | **Owner.** Flagged. |
| Christian | Living. #7 sketches Christ and Mary as avatars. Depicting them as game characters, by machine, is a decision about the game's audience, not an art task. | **Owner.** Flagged. |
| Any tradition that forbids images of its holy figures | Never generated. Not a question. | Nobody: out of scope. |

For every pantheon: figures are clothed, dignified and drawn from the primary
sources the mapping document cites, and the subject list is the check against
the model's habits (generic fantasy costume, mixed-up attributes, exoticised
faces).

### Scope

This pipeline adds assets and a script. It changes no stack choice. If a
later step wants Git LFS, an image CDN or a schema change for skin selection,
that is its own ticket, and a stack change goes through the Epic first.

## First slice and proposed tickets

### What it costs

Money: none for the models; the archive is set to fetch both (arrival
unconfirmed, question 3). Time is the cost, and
it is unmeasured. Taking the archive's "minutes per picture" at face value,
and only as an illustration: 24 candidates at 5 to 15 minutes each is 2 to 6
hours of CPU on a machine that also serves media; a full nine-subject set at
four candidates each is 36 images, 3 to 9 hours on the one model the bake-off
picks. Those numbers are
replaced by measured ones in the first ticket. If they come out much worse,
question 1 (where to run) decides the rest of the plan.

### First slice: Egyptian avatar portraits

One pantheon, one surface. Egyptian is the right pantheon because its mapping
is locked, it needs no new owner decision, and #33 is open and waiting for
exactly these nine files. Portraits are the right surface because the path
convention and the fallback already exist, so an accepted image of any of the
eight encounter avatars shows up in the game with no new format. Bastet is the
exception: Malkuth's portrait is not rendered today.

The slice has a gate in the middle: a bake-off on three subjects before the
others are rendered, so the model and the look are chosen on 24 pictures
before any full set is rendered.

### Proposed tickets

Listed here only. None is filed.

| # | Ticket | Scope in one line | Size | Depends on |
| --- | --- | --- | --- | --- |
| 1 | Bake-off: two models, three Egyptian subjects | Read both licences at the pinned revisions, render Thoth, Isis and Horus in both looks of question 12 with two seeds per look on each Apache-2.0 model (24 pictures), record minutes per image and peak memory (question 13), and give the owner contact sheets to pick a model and a look. | S | Questions 1, 3, 4, 5 |
| 2 | Style guide and Egyptian subject list | Write the style guide for the chosen look and the nine subject entries, each attribute cited to `reference/pantheons/egyptian.md`. | S | 1 |
| 3 | Pipeline script and manifest | `scripts/art/`: prompt assembly, candidate rendering, contact sheets, post-processing, the manifest, and the test that every generated image has a record and an allowed model. | M | 1, 2, questions 8, 9 |
| 4 | Egyptian portraits | Render, review and commit the eight encounter portraits, plus Bastet if #33 wires a Malkuth companion portrait; delivers the asset half of #33 (8 of its 9 files until the companion portrait is wired). | M | 3 |
| 5 | Greco-Roman portraits with provenance | Regenerate the Greco-Roman set in the same look, so every shipped portrait has a record. | M | 4, question 10 |
| 6 | Shell images | Ten abstract images under the Shell rule, and the design of where they appear. | M | 3, question 11 |
| 7 | Pantheon card skin | 22 Major Arcana in one pantheon's look, delivered as a skin in the #410 format. | L | 3, #410's format shipped |
| 8 | Tree and node art as a skin | Node or backdrop art in the #412 format. | M | 3, #412's format shipped |
| 9 | Mapping document for the next pantheon | The `reference/pantheons/<id>.md` a new pantheon needs before any image. Design work, not image work. | M | Question 6 |

Sizes: S is under a day, M one to three days, L about a week, each including
owner review rounds and not counting render time.

Tickets 1 and 4 need someone to run jobs on the owner's hardware. Unless the
owner sets up a runner (question 5), each is partly a manual task for the
owner.

## Open questions for the owner

Each has options and a recommendation. Questions 1, 3, 4 and 5 block the
first ticket.

1. **Where do the images get generated?**
   - A. On the home server or the workstation, on CPU.
   - B. On a rented GPU, with the same model revisions downloaded there.
   - C. On a GPU bought for the home server.
   - **Recommendation: A for the bake-off**, because it costs nothing and
     measures the real number. Move to B only if a nine-image set takes more
     than a night. C is a hardware purchase beyond this project's scope.

2. **Is the game commercial, now or later?** This decides whether a
   non-commercial model could ever be used.
   - A. Treat it as commercial: Apache-2.0 models only.
   - B. Treat it as a hobby project and allow non-commercial licences.
   - **Recommendation: A.** The repo is public and deployed, and A can never
     force an image to be removed.

3. **Have the two Apache-2.0 models actually arrived, and do their licence
   files at the pinned commits say Apache-2.0?** `INDEX.tsv` and each repo's
   `SOURCE` file on the server answer the first half; reading the licence file
   in each folder answers the second.
   - **Recommendation:** the owner checks both before ticket 1 starts. If one
     model is missing or its licence differs, the bake-off runs on the other.

4. **Which loader?**
   - A. A `diffusers` script in a container with no network.
   - B. ComfyUI with saved workflows.
   - **Recommendation: A.** It is scriptable, it records every setting by
     construction, and the archive notes say these folders load with
     `diffusers` as they are. B is better for exploring by hand and worse for
     a reviewable record.

5. **Who starts a generation job?**
   - A. The owner, by hand, from a command the pipeline ticket documents.
   - B. A runner on the home server, added through a ticket in the Ansible
     repo, that a job file triggers.
   - **Recommendation: A** until the look is settled. B is worth a ticket in
     the Ansible repo only once more than one set is queued. Either way,
     agents in this repo do not connect to the server.

6. **Which pantheon after Egyptian, if any?**
   - A. None yet: finish Egyptian and give Greco-Roman a provenance record.
   - B. Norse.
   - C. Hindu.
   - D. Christian.
   - **Recommendation: A.** B needs a mapping document and an exclusion list
     for misused symbols. C and D are flagged under Constraints: each is the
     owner's call, and for both the recommendation is to decide with advice
     from someone inside the tradition, or not to do it.

7. **Licence of the generated images: keep the CC0 waiver?**
   - A. Yes, as `assets/portraits/LICENSE.md` does now.
   - B. Another licence.
   - **Recommendation: A.** It matches the existing files and claims nothing
     the law may not grant.

8. **Where do full-size sources and rejected candidates live?**
   - A. Outside git, on the home server, with the SHA-256 in the manifest.
   - B. Committed to the repo.
   - C. Git LFS.
   - **Recommendation: A.** B adds megabytes per image for files the game
     never loads; C is a stack change. A's weakness is a single copy, so the
     folder should be inside the server's backup set.

9. **How is the background removed?**
   - A. A segmentation model, once one with a clear licence is chosen and
     added to the archive.
   - B. Prompt for a flat background and key it out with `ffmpeg`.
   - C. Keep the background and change the portrait frame's design.
   - **Recommendation: B for the bake-off**, since it needs no new tool, and
     judge the edges there. If they are poor, A, with the tool recorded in the
     manifest like any model.

10. **Replace the existing Greco-Roman portraits?**
    - A. Yes, regenerate all of them in the new look with full records.
    - B. Keep them and accept the missing record.
    - C. Keep them only until commissioned art arrives.
    - **Recommendation: A**, after the Egyptian set is accepted, so the two
      pantheons match and nothing shipped lacks a record. Say also what
      happens to the unbound Artemis portrait: the recommendation is to drop
      it.

11. **Do Shells get images at all?**
    - A. No: they stay drawn in code.
    - B. Yes, abstract only.
    - **Recommendation: A for now.** The current treatment already follows
      the naming rule, and an image model's first instinct for the subject is
      the figure the design rules out.

12. **What should the look be?**
    - A. Close to the current portraits: painterly, full colour.
    - B. Close to the 1910 Pam-A card scans: ink line and flat colour, so portraits
      and cards read as one world.
    - C. Something new.
    - **Recommendation:** render A and B in the bake-off and choose from the
      contact sheets. B is the hypothesis worth testing first, since the cards
      are the one art asset that will not change.

13. **What is each candidate model good at, and does it run here at all?** The
    inventory records no strengths, no load history, no minutes per image, and
    not whether a 23 to 33 GB repo fits in about 30 GB of RAM.
    - A. Settle it by the bake-off, which measures all of it.
    - B. The owner reports what they already know from using the models.
    - **Recommendation: A**, with anything from B written into ticket 1 first
      so the bake-off does not repeat it.

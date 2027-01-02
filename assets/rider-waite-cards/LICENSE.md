# Waite-Smith card asset licensing

> Provenance notes written by the maintainers, not legal advice. Each
> claim below names the basis it rests on; verify against your own
> jurisdiction before relying on it commercially.

The 22 major arcana JPEGs in this directory are **unmodified downloads
from Wikimedia Commons** of a 1910 "Pam-A" printing of the tarot deck
drawn by Pamela Colman Smith under the direction of A. E. Waite and
first published by William Rider & Son, London, in December 1909. The
Commons set is "Rider-Waite-Smith tarot deck (TaionWC)", sourced from
scans at <http://muzendo.jp/blog/>.

Every file is byte-identical to the Commons original; the SHA-1 in the
table below is the one the Commons `imageinfo` API reports, so provenance
can be re-verified at any time:

```bash
sha1sum assets/rider-waite-cards/*.jpg
```

## Why these are free to use

- **United States:** published 1909/1910, i.e. before 1931, so the
  artwork is in the public domain regardless of any renewal history.
- **UK / EU / life+70 jurisdictions:** the term runs from the death of
  the last surviving author, Pamela Colman Smith (d. 1951), so the work
  entered the public domain on 2022-01-01.
- **The scans themselves:** faithful photographic reproductions of a
  public-domain 2D work gain no new copyright under the US authority
  usually cited (*Bridgeman Art Library v. Corel*, S.D.N.Y. 1999, a
  district-court decision followed widely but not binding everywhere)
  and, in EU member states, under Directive 2019/790 Art. 14. The UK has
  no Art. 14 equivalent and relies on case law, so the UK position on
  scans is less settled than on the underlying art. Commons tags the
  files `PD-old-80-expired` and `CC-PD-Mark` (visible on each file page
  linked in the table below).

## What is NOT covered (do not swap these in)

- **US Games Systems' 1971 recolour** and its later variants (Universal
  Waite, Radiant Rider-Waite, Centennial, etc.). US Games claims
  copyright in those colourings, card backs and boxes. The previous
  contents of this folder and of `public/rider-waite-cards/` were
  199×340 JPEGs of unknown origin whose colourway matched the 1971
  edition; both copies were removed in #369. Removal is forward-only:
  the old files remain in git history before that merge and nobody
  should read "removed" as "purged".
- **The "Rider-Waite" and "Rider" trademarks**, held by US Games. Use
  "Waite-Smith" or "Smith-Waite" in any product-facing copy; naming the
  source in a credits line is fine.
- **Tarot de Marseille modern editions:** the 1930 Grimaud / Paul
  Marteau recolour, the 1997 Camoin-Jodorowsky restoration and the
  Flornoy restorations are 20th/21st-century derivative works and should
  be treated as protected; the CBD Tarot (Yoav Ben-Dov) is distributed
  under a Creative Commons non-commercial licence per its author's
  site. If a Marseille look is ever wanted, use the
  Jean Dodal (1701-1715) or Nicolas Conver (1760) scans on Wikimedia
  Commons / BnF Gallica, which are public domain on the same basis as
  the files here.

## Per-file inventory

| File | Commons source | Dimensions | SHA-1 |
|---|---|---|---|
| `00-fool.jpg` | [File:RWS Tarot 00 Fool.jpg](https://commons.wikimedia.org/wiki/File:RWS_Tarot_00_Fool.jpg) | 1144×1919 | `a707c0123b59fd2420b05645e9d3d16b74235b42` |
| `01-magician.jpg` | [File:RWS Tarot 01 Magician.jpg](https://commons.wikimedia.org/wiki/File:RWS_Tarot_01_Magician.jpg) | 1108×1920 | `d24df085c3c22da8cd7f88c0f2a4256c6ae50fda` |
| `02-high-priestess.jpg` | [File:RWS Tarot 02 High Priestess.jpg](https://commons.wikimedia.org/wiki/File:RWS_Tarot_02_High_Priestess.jpg) | 1117×1919 | `bb96b30d13035c34a06006ea4aca8ab9a5a98506` |
| `03-empress.jpg` | [File:RWS Tarot 03 Empress.jpg](https://commons.wikimedia.org/wiki/File:RWS_Tarot_03_Empress.jpg) | 1123×1920 | `0c04891e42d51937390049994de8ac8867b201a1` |
| `04-emperor.jpg` | [File:RWS Tarot 04 Emperor.jpg](https://commons.wikimedia.org/wiki/File:RWS_Tarot_04_Emperor.jpg) | 1117×1919 | `3fc0742d9a9199a226641a86b099df9540cfc3a3` |
| `05-hierophant.jpg` | [File:RWS Tarot 05 Hierophant.jpg](https://commons.wikimedia.org/wiki/File:RWS_Tarot_05_Hierophant.jpg) | 1114×1919 | `1e7b864bcaf4c672d8fdf17e2abf7379326949c4` |
| `06-lovers.jpg` | [File:RWS Tarot 06 Lovers.jpg](https://commons.wikimedia.org/wiki/File:RWS_Tarot_06_Lovers.jpg) | 1122×1920 | `1c18b372fc4658948f2d1e9770b2aa87a2e4ac02` |
| `07-chariot.jpg` | [File:RWS Tarot 07 Chariot.jpg](https://commons.wikimedia.org/wiki/File:RWS_Tarot_07_Chariot.jpg) | 1111×1919 | `8a93a2130017d32a7e8f9612d0874b5b1b41f83d` |
| `08-strength.jpg` | [File:RWS Tarot 08 Strength.jpg](https://commons.wikimedia.org/wiki/File:RWS_Tarot_08_Strength.jpg) | 1114×1919 | `16baefeee43cee6b285838d27af690a0cf7e9db6` |
| `09-hermit.jpg` | [File:RWS Tarot 09 Hermit.jpg](https://commons.wikimedia.org/wiki/File:RWS_Tarot_09_Hermit.jpg) | 1123×1920 | `106bf91c47522063c78d60ab412c53064541f617` |
| `10-wheel-of-fortune.jpg` | [File:RWS Tarot 10 Wheel of Fortune.jpg](https://commons.wikimedia.org/wiki/File:RWS_Tarot_10_Wheel_of_Fortune.jpg) | 1104×1920 | `0758555fa3b5960fb631cba01879f3be0260a278` |
| `11-justice.jpg` | [File:RWS Tarot 11 Justice.jpg](https://commons.wikimedia.org/wiki/File:RWS_Tarot_11_Justice.jpg) | 1114×1919 | `16404e646dac8b8f5de4841b9259065059a04f71` |
| `12-hanged-man.jpg` | [File:RWS Tarot 12 Hanged Man.jpg](https://commons.wikimedia.org/wiki/File:RWS_Tarot_12_Hanged_Man.jpg) | 1092×1920 | `41d2398a09087cc2936fcc70fcde7d92552331fd` |
| `13-death.jpg` | [File:RWS Tarot 13 Death.jpg](https://commons.wikimedia.org/wiki/File:RWS_Tarot_13_Death.jpg) | 1111×1919 | `a49bfe7b626af084f33a67dbb22c001718f80a80` |
| `14-temperance.jpg` | [File:RWS Tarot 14 Temperance.jpg](https://commons.wikimedia.org/wiki/File:RWS_Tarot_14_Temperance.jpg) | 1106×1920 | `2d9eb7320f00cbf6d9e7ae334853ff7185a6b769` |
| `15-devil.jpg` | [File:RWS Tarot 15 Devil.jpg](https://commons.wikimedia.org/wiki/File:RWS_Tarot_15_Devil.jpg) | 1090×1920 | `fc1d9242a524d82317fc45b27ef9e93af550b082` |
| `16-tower.jpg` | [File:RWS Tarot 16 Tower.jpg](https://commons.wikimedia.org/wiki/File:RWS_Tarot_16_Tower.jpg) | 1109×1920 | `c9da59cdde2b85b49c9e0ce67a6a08c7893ca926` |
| `17-star.jpg` | [File:RWS Tarot 17 Star.jpg](https://commons.wikimedia.org/wiki/File:RWS_Tarot_17_Star.jpg) | 1114×1919 | `e220037a9310a12abd5733711810b4497a23ef77` |
| `18-moon.jpg` | [File:RWS Tarot 18 Moon.jpg](https://commons.wikimedia.org/wiki/File:RWS_Tarot_18_Moon.jpg) | 1111×1919 | `e85cd51cdb95ef3b46284c0c317f72414b4ef30e` |
| `19-sun.jpg` | [File:RWS Tarot 19 Sun.jpg](https://commons.wikimedia.org/wiki/File:RWS_Tarot_19_Sun.jpg) | 1114×1919 | `c12879caebe972e194e81743e5925c5b8c5607d8` |
| `20-judgement.jpg` | [File:RWS Tarot 20 Judgement.jpg](https://commons.wikimedia.org/wiki/File:RWS_Tarot_20_Judgement.jpg) | 1115×1920 | `19f6e9aae7c8169c75946e3eeb2b517cb295eb53` |
| `21-world.jpg` | [File:RWS Tarot 21 World.jpg](https://commons.wikimedia.org/wiki/File:RWS_Tarot_21_World.jpg) | 1112×1920 | `5b41b2ebeffac2fea5348b2607479a4ee0fd99b8` |

## Runtime use

`components/cards/ArcanumCard.tsx` renders the art zone from
`public/rider-waite-cards/<NN>-<name>.webp`. The default card skin,
`data/skins/cards/waite-smith.ts`, maps each card to its file and
restates this file's provenance and licence basis in its `provenance`
and `licence` fields; keep the two in step. Those WebPs are **derived**
from the source JPEGs in this directory; the originals stay untouched so
the SHA-1 table above remains valid.

Rebuild recipe (reproducible: the same ffmpeg/libwebp build produces
byte-identical output, so a developer can regenerate without diff churn;
the committed WebPs were made with ffmpeg 5.1.9 / libwebp as packaged in
Debian 12):

```bash
for src in assets/rider-waite-cards/[0-2][0-9]-*.jpg; do
  name=$(basename "$src" .jpg)
  ffmpeg -y -loglevel error -i "$src" -vf "scale=400:-2:flags=lanczos" \
    -c:v libwebp -compression_level 6 -quality 75 -preset picture \
    "public/rider-waite-cards/$name.webp"
done
```

Requires `ffmpeg` ≥ 5 with `libwebp`. 400 px wide (≈ 670 px tall) covers
the card's 180-unit art zone at 2× device pixel ratio with headroom; the
set weighs ~1.6 MB total, ~45–85 KB per card.

## Alternative set

Commons also hosts the 1909 first printing ("Roses & Lilies" back,
category "Rider-Waite tarot deck (Roses & Lilies)", files
`RWS1909 - NN <Name>.jpeg`, ~830×1430, scanned by Saskia Jansen). It is
public domain on the same basis and is the one to reach for if the
exact 1909 edition ever matters more than resolution.

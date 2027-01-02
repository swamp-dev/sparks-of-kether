/**
 * Skin manifests (#422). A skin is a typed manifest in the repo plus its
 * asset files: reviewed code, so its licence fields are reviewed with it.
 *
 * `SkinManifestBase` is the envelope both skin kinds share; `CardSkin`
 * adds the card-specific fields. The format is defined in
 * `docs/plans/tarot-skins.md` § Skin format.
 */

export interface SkinProvenance {
  /** 'Pamela Colman Smith', 'Jean Dodal', 'Sparks of Kether'. */
  readonly maker: string;
  /** '1909', '1701-1715', '2027'. */
  readonly date: string;
  /** The printing or scan: '1910 "Pam-A" printing'. */
  readonly edition?: string;
  /** Holding institution. */
  readonly holder?: string;
  /** A condition the holder sets apart from copyright. */
  readonly holderTerms?: string;
  /** Where the files came from. */
  readonly sourceUrl?: string;
  /** Shown verbatim when the source asks for one. */
  readonly creditLine?: string;
  /** Repo path of the model and prompt record, for generated art. */
  readonly generatorRecord?: string;
  /**
   * Repo path of the LICENSE.md with the per-file table. Required when the
   * skin ships asset files.
   */
  readonly licenceFile?: string;
}

export interface SkinLicence {
  /** The whole list: nothing non-commercial, no-derivatives or of unknown source. */
  readonly status: 'public-domain' | 'cc0' | 'cc-by' | 'project-original';
  /** One sentence: why this status holds. */
  readonly basis: string;
  /** URLs; at least one, except for 'project-original'. */
  readonly evidence: readonly string[];
}

export interface SkinManifestBase {
  /** kebab-case, unique within its kind. */
  readonly id: string;
  readonly kind: 'cards' | 'tree';
  /** Shown in the picker and the credits. */
  readonly name: string;
  /** The tradition a skin draws on and what it leaves out; shown in the credits. */
  readonly culturalNote?: string;
  readonly provenance: SkinProvenance;
  readonly licence: SkinLicence;
}

export interface CardSkinArt {
  /** Image height / width; 1.74 for the Pam-A scans. */
  readonly aspect: number;
  /** viewBox units hidden above the art zone. */
  readonly cropTop: number;
  /** 'void' is the dark duotone filter; 'natural' shows the file as it is. */
  readonly treatment: 'void' | 'natural';
  /** The 12% accent overlay. */
  readonly tint: boolean;
}

export interface CardSkin extends SkinManifestBase {
  readonly kind: 'cards';
  /** URL path of the shipped files: '/rider-waite-cards', '/skins/cards/marseille-dodal'. */
  readonly basePath: string;
  readonly format: 'webp' | 'svg';
  /**
   * Game arcanum number 0..21 -> filename. Keyed by the game's numbering
   * (Strength 8, Justice 11), whatever the deck prints. May be partial: a
   * missing card comes from the default skin.
   */
  readonly cards: Readonly<Partial<Record<number, string>>>;
  readonly art: CardSkinArt;
  /** Per-card override, for a card whose figure sits lower or higher than the deck's others. */
  readonly cardArt?: Readonly<Partial<Record<number, { readonly cropTop?: number }>>>;
}

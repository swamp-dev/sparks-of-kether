import { CARD_SKINS, type CardSkin } from '@/data/skins/cards';

/**
 * The "Card art" credits on `/about` (#426), generated from the card skin
 * registry. Every line comes from a manifest field, so a skin cannot be
 * registered without its credit, and no per-skin copy lives here. Some
 * sources ask for a visible credit on reuse: that is `creditLine`, shown
 * verbatim.
 *
 * No hooks and no client state: it renders on the server with the page.
 */

const LICENCE_LABELS: Readonly<Record<CardSkin['licence']['status'], string>> = {
  'public-domain': 'Public domain',
  cc0: 'CC0',
  'cc-by': 'CC BY',
  'project-original': 'Original to this project',
};

/** The link text for a source with no named holder: the host it points at. */
function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

interface CardArtCreditsProps {
  /** The skins to credit. Defaults to the registry; tests inject their own. */
  readonly skins?: readonly CardSkin[];
}

export function CardArtCredits({ skins = CARD_SKINS }: CardArtCreditsProps): JSX.Element {
  return (
    <section aria-labelledby="card-art-credits" data-about-section="card-art-credits">
      <h2 id="card-art-credits" className="text-center font-display text-2xl tracking-widest">
        Card art
      </h2>
      <ul className="mx-auto mt-8 max-w-2xl space-y-8">
        {skins.map((skin) => (
          <SkinCredit key={skin.id} skin={skin} />
        ))}
      </ul>
    </section>
  );
}

function SkinCredit({ skin }: { readonly skin: CardSkin }): JSX.Element {
  const { maker, date, holder, holderTerms, sourceUrl, creditLine } = skin.provenance;
  const sourceName = holder ?? (sourceUrl === undefined ? undefined : hostOf(sourceUrl));

  return (
    <li className="text-sm leading-relaxed">
      <h3 className="font-display text-lg tracking-wider">{skin.name}</h3>
      <p className="mt-1 opacity-90">{`${maker}, ${date}`}</p>
      <dl className="mt-2 space-y-1">
        {sourceName !== undefined && (
          <div className="flex gap-2">
            <dt className="opacity-60">Source</dt>
            <dd>
              {sourceUrl === undefined ? (
                sourceName
              ) : (
                <a
                  href={sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="break-words underline decoration-veil/40 underline-offset-2 hover:decoration-veil"
                >
                  {sourceName}
                </a>
              )}
            </dd>
          </div>
        )}
        <div className="flex gap-2">
          <dt className="opacity-60">Licence</dt>
          <dd>{LICENCE_LABELS[skin.licence.status]}</dd>
        </div>
      </dl>
      {creditLine !== undefined && <p className="mt-2">{creditLine}</p>}
      {holderTerms !== undefined && <p className="mt-2 opacity-75">{holderTerms}</p>}
      {skin.culturalNote !== undefined && <p className="mt-2 opacity-75">{skin.culturalNote}</p>}
    </li>
  );
}

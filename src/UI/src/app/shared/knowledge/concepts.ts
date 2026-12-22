import { IndicatorOption } from '../../interfaces/catalog';
import { KnowledgeConcept } from '../../interfaces/knowledge';
import { AppLink, connectedLink } from '../url/app-links';

/** A concept (ADR-0100) as a list or the search shows it: its published indicators, the ones that show it best first. */
export interface ConceptSummary {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly indicators: readonly IndicatorOption[];
  /** In how many datasets they are. */
  readonly datasets: number;
  /** Its best indicator's connected data, where its other versions and sources are listed. */
  readonly link: AppLink;
}

/** The concepts in the file's order; an indicator the catalog does not list is left out, and a concept left without any. */
export function conceptSummaries(
  concepts: readonly KnowledgeConcept[],
  options: readonly IndicatorOption[],
  text: (text: Readonly<Record<string, string>>) => string,
): ConceptSummary[] {
  const byKey = new Map(options.map((o) => [o.key, o] as const));
  return concepts.flatMap((c) => {
    const indicators = [...new Set([...c.lead, ...c.indicators])].flatMap((key) => {
      const option = byKey.get(key);
      return option ? [option] : [];
    });
    return indicators.length > 0
      ? [
          {
            id: c.id,
            name: text(c.name),
            description: text(c.description),
            indicators,
            datasets: new Set(indicators.map((o) => o.dataset.id)).size,
            link: connectedLink(indicators[0].ref),
          },
        ]
      : [];
  });
}

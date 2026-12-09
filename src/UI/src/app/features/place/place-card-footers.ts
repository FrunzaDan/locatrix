import { SourceInfo } from '../../interfaces/catalog';
import { dataDisclaimer } from '../../core/data/download-credits';
import { ImageFooter } from '../../shared/export/image-credits';
import { SectionView } from './place-page.views';

/**
 * What a downloaded image of each category card says under it (wave 11, agent E; owner, question 6), by category id:
 * the category and place, the notes on values the app computes, the sources' attributions and the disclaimer.
 */
export function placeCardFooters(
  sections: readonly SectionView[],
  place: string,
  app: string,
  sources: (ids: readonly string[]) => readonly SourceInfo[],
): Map<string, ImageFooter> {
  const disclaimer = dataDisclaimer(app);
  return new Map(
    sections.map((c): [string, ImageFooter] => {
      const datasets = [...c.datasets, ...c.children.flatMap((child) => child.datasets)];
      const notes = datasets.flatMap((d) =>
        d.rows.flatMap((r) => {
          const name = r.row.indicator.name;
          const formula = r.row.indicator.formula;
          return r.computed === 'formula'
            ? [
                $localize`:Note in the footer of a downloaded category card about an indicator the app computes with a formula; INDICATOR then its FORMULA@@exports.image.cardFormula:${name}:indicator:: computed by ${app}:app: as ${formula}:formula:`,
              ]
            : r.computed === 'sum'
              ? [
                  $localize`:Note in the footer of a downloaded category card about an indicator the app adds up from smaller areas@@exports.image.cardSum:${name}:indicator:: computed by ${app}:app: from smaller areas`,
                ]
              : [];
        }),
      );
      const sourceIds = [...new Set(datasets.flatMap((d) => d.dataset.sourceIds))];
      const categoryName = c.name;
      return [
        c.id,
        {
          title: $localize`:Title in the footer of a downloaded category card; CATEGORY such as Demography, then the PLACE@@exports.image.cardTitle:${categoryName}:category:: ${place}:place:`,
          computed: notes.length > 0,
          notes,
          attributions: [
            ...new Set(
              sources(sourceIds)
                .map((s) => s.attribution)
                .filter((a) => !!a),
            ),
          ],
          disclaimer,
        },
      ];
    }),
  );
}

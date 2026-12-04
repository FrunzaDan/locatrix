import {
  Catalog,
  CountryInfo,
  DatasetInfo,
  IndicatorDefinition,
  Licence,
  OverlayInfo,
  Provenance,
  SourceInfo,
} from '../interfaces/catalog';

/**
 * Units the app recognises as codes and words itself in every language (`utils/format.ts`): never translated, so the
 * comparisons with them keep working. Mirrors `CatalogLocaliser.AppFormattedUnits` in the pipeline.
 */
export const APP_FORMATTED_UNITS: ReadonlySet<string> = new Set(['percent', 'persons']);

/**
 * The catalog with its texts in `language` (ADR-0029): every text field the app shows is replaced by its translation
 * from `catalog.texts[language]`, looked up by the English text; a text without one stays English. The same fields as
 * the pipeline's `CatalogLocaliser.Texts`. Ids, codes, paths, dates and the per-language level counts are untouched;
 * the translation table itself is dropped, so components only ever see one language.
 */
export function localiseCatalog(catalog: Catalog, language: string): Catalog {
  const { texts, ...rest } = catalog;
  const table = texts?.[language];
  if (!table) {
    return rest;
  }
  const t = (text: string): string => table[text] ?? text;
  const licence = (l: Licence): Licence => ({ ...l, name: t(l.name) });
  const provenance = (p: Provenance): Provenance => ({ ...p, notes: p.notes.map(t) });

  const country = (c: CountryInfo): CountryInfo => ({
    ...c,
    name: t(c.name),
    levels: c.levels.map((l) => ({
      ...l,
      name: t(l.name),
      ...(l.plural === undefined ? {} : { plural: t(l.plural) }),
    })),
    ...(c.featured === undefined
      ? {}
      : {
          featured: {
            kpis: c.featured.kpis.map((k) => ({ ...k, label: t(k.label) })),
            rankings: c.featured.rankings.map((r) => ({ ...r, title: t(r.title) })),
          },
        }),
  });

  const source = (s: SourceInfo): SourceInfo => ({
    ...s,
    name: t(s.name),
    publisher: t(s.publisher),
    attribution: t(s.attribution),
    licence: licence(s.licence),
  });

  const indicator = (i: IndicatorDefinition): IndicatorDefinition => ({
    ...i,
    name: t(i.name),
    description: t(i.description),
    unit: APP_FORMATTED_UNITS.has(i.unit) ? i.unit : t(i.unit),
    ...(i.formula === undefined ? {} : { formula: t(i.formula) }),
  });

  const dataset = (d: DatasetInfo): DatasetInfo => ({
    ...d,
    title: t(d.title),
    description: t(d.description),
    updateFrequency: t(d.updateFrequency),
    indicators: d.indicators.map(indicator),
    provenance: provenance(d.provenance),
    ...(d.flags === undefined
      ? {}
      : { flags: d.flags.map((f) => (f.label === undefined ? f : { ...f, label: t(f.label) })) }),
    ...(d.licence === undefined ? {} : { licence: licence(d.licence) }),
  });

  const overlay = (o: OverlayInfo): OverlayInfo => ({
    ...o,
    title: t(o.title),
    description: t(o.description),
    period: t(o.period),
    provenance: provenance(o.provenance),
    properties: o.properties.map((p) => ({
      ...p,
      name: t(p.name),
      ...(p.unit === undefined ? {} : { unit: t(p.unit) }),
      ...(p.bands === undefined
        ? {}
        : { bands: p.bands.map((b) => ({ ...b, label: t(b.label) })) }),
    })),
    style: {
      ...o.style,
      ...(o.style.categories === undefined
        ? {}
        : { categories: o.style.categories.map((c) => ({ ...c, label: t(c.label) })) }),
    },
    ...(o.licence === undefined ? {} : { licence: licence(o.licence) }),
  });

  return {
    ...rest,
    countries: rest.countries.map(country),
    sources: rest.sources.map(source),
    datasets: rest.datasets.map(dataset),
    ...(rest.overlays === undefined ? {} : { overlays: rest.overlays.map(overlay) }),
    ...(rest.categories === undefined
      ? {}
      : { categories: rest.categories.map((c) => ({ ...c, name: t(c.name) })) }),
  };
}

import {
  Catalog,
  CatalogDetails,
  CatalogEntryDetails,
  CountryInfo,
  DatasetInfo,
  IndicatorDefinition,
  Licence,
  OverlayInfo,
  OverlayValue,
  SourceInfo,
  UnitForms,
} from '../../interfaces/catalog';
import { GeographyArtifact } from '../../interfaces/geography';

/**
 * Units the app recognises as codes and words itself in every language (`core/i18n/format.ts`): never translated, so the
 * comparisons with them keep working. Mirrors `CatalogLocaliser.AppFormattedUnits` in the pipeline.
 */
export const APP_FORMATTED_UNITS: ReadonlySet<string> = new Set(['percent', 'persons']);

/**
 * The untranslated unit `localiseCatalog` keeps on an indicator whose unit it translates: an app-only member, never in
 * a published file (so not on `IndicatorDefinition`, which mirrors the contract). Read it with {@link untranslatedUnit}.
 */
export interface UntranslatedUnit {
  /** The unit as published ("lei per inhabitant") when `unit` holds its translation ("lei pe locuitor"). */
  readonly sourceUnit?: string;
}

/**
 * The indicator's unit as published, whatever the language: what code that decides from a unit's words (a rate, a
 * percentage) must read, since the shown `unit` may be a translation. Display code keeps reading `unit`.
 */
export function untranslatedUnit(
  indicator: Pick<IndicatorDefinition, 'unit'> & UntranslatedUnit,
): string {
  return indicator.sourceUnit ?? indicator.unit;
}

type OverlayCategory = NonNullable<OverlayInfo['style']['categories']>[number];

/** The untranslated label `localiseCatalog` keeps on a class of a map layer whose label it translates: app-only, as above. */
export interface UntranslatedLabel {
  readonly sourceLabel?: string;
}

/**
 * The name a map feature is shown by. A layer whose features have no names of their own (flood zones, noise) names them
 * after their class, in English: that name becomes the class's label in the site's language. Any other stays as it is.
 */
export function featureName(
  overlay: Pick<OverlayInfo, 'style'>,
  properties: Readonly<Record<string, OverlayValue>>,
): string {
  const name = String(properties['name'] ?? '');
  const { colorBy, categories } = overlay.style;
  const own: (OverlayCategory & UntranslatedLabel) | undefined =
    colorBy === undefined ? undefined : categories?.find((c) => c.value === properties[colorBy]);
  return own?.sourceLabel === name ? own.label : name;
}

/** A language's translations of catalog texts: English text → translation (`CatalogTexts.texts`, ADR-0029). */
export type TextTable = Readonly<Record<string, string>>;

/**
 * The catalog with its texts translated by `table` (ADR-0029; the core part of `catalog-texts/<language>.json`,
 * ADR-0044): every text field the app shows is replaced by its translation, looked up by the English text; a text
 * without one stays English. The same fields as the pipeline's `CatalogLocaliser.CoreTexts`. Ids, codes, paths, dates
 * and the per-language level counts are untouched. The unit forms become the language's (`unitForms`, that file's
 * forms by English unit) keyed by the unit text shown ({@link localisedUnitForms}). Without a table (English) the
 * catalog is returned as it is.
 */
export function localiseCatalog(
  catalog: Catalog,
  table: TextTable | undefined,
  unitForms?: UnitForms,
): Catalog {
  if (!table) {
    return catalog;
  }
  const t = (text: string): string => table[text] ?? text;
  // The English forms never reach another language: its own replace them, or none (the unit's text is written).
  const forms = localisedUnitForms(unitForms, table);
  const licence = (l: Licence): Licence => ({ ...l, name: t(l.name) });

  const country = (c: CountryInfo): CountryInfo => ({
    ...c,
    name: t(c.name),
    levels: c.levels.map((l) => ({
      ...l,
      name: t(l.name),
      ...(l.plural === undefined ? {} : { plural: t(l.plural) }),
    })),
  });

  const source = (s: SourceInfo): SourceInfo => ({
    ...s,
    name: t(s.name),
    publisher: t(s.publisher),
    attribution: t(s.attribution),
    licence: licence(s.licence),
  });

  const classOf = (c: OverlayCategory): OverlayCategory & UntranslatedLabel => {
    const label = t(c.label);
    // The published label stays readable: features named after their class carry it (`featureName`).
    return { ...c, label, ...(label === c.label ? {} : { sourceLabel: c.label }) };
  };

  const indicator = (i: IndicatorDefinition): IndicatorDefinition & UntranslatedUnit => {
    const unit = APP_FORMATTED_UNITS.has(i.unit) ? i.unit : t(i.unit);
    return {
      ...i,
      name: t(i.name),
      unit,
      // The published unit stays readable for the checks on its words (`untranslatedUnit`).
      ...(unit === i.unit ? {} : { sourceUnit: i.unit }),
      ...(i.formula === undefined ? {} : { formula: t(i.formula) }),
      ...(i.counts?.unit === undefined ? {} : { counts: { ...i.counts, unit: t(i.counts.unit) } }),
      // ADR-0048 category values and the ADR-0041 band label (the pipeline's CatalogLocaliser publishes both).
      ...(i.categories === undefined
        ? {}
        : { categories: i.categories.map((c) => ({ ...c, label: t(c.label) })) }),
      ...(i.band === undefined ? {} : { band: { ...i.band, label: t(i.band.label) } }),
      // A cited target's label and act (ADR-0057); value, URL and year untouched.
      ...(i.reference === undefined
        ? {}
        : {
            reference: {
              ...i.reference,
              label: t(i.reference.label),
              citation: t(i.reference.citation),
            },
          }),
    };
  };

  const dataset = (d: DatasetInfo): DatasetInfo => ({
    ...d,
    title: t(d.title),
    description: t(d.description),
    updateFrequency: t(d.updateFrequency),
    indicators: d.indicators.map(indicator),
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
      ...(o.style.categories === undefined ? {} : { categories: o.style.categories.map(classOf) }),
    },
    ...(o.licence === undefined ? {} : { licence: licence(o.licence) }),
  });

  return {
    ...catalog,
    unitForms: forms,
    countries: catalog.countries.map(country),
    sources: catalog.sources.map(source),
    datasets: catalog.datasets.map(dataset),
    ...(catalog.overlays === undefined ? {} : { overlays: catalog.overlays.map(overlay) }),
    ...(catalog.categories === undefined
      ? {}
      : { categories: catalog.categories.map((c) => ({ ...c, name: t(c.name) })) }),
    ...(catalog.scenes === undefined
      ? {}
      : {
          scenes: catalog.scenes.map((s) => ({
            ...s,
            title: t(s.title),
            question: t(s.question),
            lookFor: t(s.lookFor),
            caveats: s.caveats.map(t),
          })),
        }),
    ...(catalog.live === undefined
      ? {}
      : { live: catalog.live.map((l) => ({ ...l, title: t(l.title) })) }),
  };
}

/**
 * The geography with the country itself named as the (translated) catalog names it: its entities file has one name per
 * place for every language, right for every place but the country.
 */
export function nameCountry(geography: GeographyArtifact, country: CountryInfo): GeographyArtifact {
  return {
    ...geography,
    entities: geography.entities.map((e) =>
      e.id === country.code ? { ...e, name: country.name } : e,
    ),
  };
}

/**
 * A language's unit forms (`CatalogTexts.unitForms`, by English unit) keyed by the unit text the language shows, as
 * `localiseCatalog` translates `IndicatorDefinition.unit`, so `formatValue` finds them by the unit it is given. Two
 * units shown with one text keep the first's forms (the pipeline leaves such units out when their forms differ).
 * Undefined without forms: the units are then written as their text, and never with the English forms.
 */
export function localisedUnitForms(
  forms: UnitForms | undefined,
  table: TextTable,
): UnitForms | undefined {
  if (!forms) {
    return undefined;
  }
  const shown: Record<string, Readonly<Record<string, string>>> = {};
  for (const [unit, own] of Object.entries(forms)) {
    const text = APP_FORMATTED_UNITS.has(unit) ? unit : (table[unit] ?? unit);
    shown[text] ??= own;
  }
  return shown;
}

/**
 * The details with their notes and indicator descriptions translated by `table` (ADR-0044: the core and details parts
 * of the language's texts together, since a text of both files is in the core part only). The same fields as
 * `CatalogLocaliser.DetailTexts`.
 */
export function localiseDetails(
  details: CatalogDetails,
  table: TextTable | undefined,
): CatalogDetails {
  if (!table) {
    return details;
  }
  const t = (text: string): string => table[text] ?? text;
  const entry = (e: CatalogEntryDetails): CatalogEntryDetails => ({
    ...e,
    notes: e.notes.map(t),
    ...(e.indicators === undefined
      ? {}
      : { indicators: e.indicators.map((i) => ({ ...i, description: t(i.description) })) }),
  });
  return {
    ...details,
    datasets: details.datasets.map(entry),
    overlays: details.overlays.map(entry),
  };
}

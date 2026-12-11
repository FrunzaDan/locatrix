/**
 * The catalog's per-language and per-dataset text files (ADR-0029, ADR-0044): the app's view of
 * `Locatrix.Domain/Catalog/CatalogDetails.cs` (`CatalogTexts`, `CatalogDescriptions`), checked like `catalog.ts`
 * (`contract.ts`, ADR-0033). Re-exported by `catalog.ts`.
 */
import type { CatalogTextsPart } from './generated/artifacts';

/** Unit text → CLDR plural category (`one`, `few`, `other`…) → the unit's form for it (`core/i18n/unit-forms.ts`). */
export type UnitForms = Readonly<Record<string, Readonly<Record<string, string>>>>;

/**
 * `catalog-descriptions/<dataset id>.json` and `<dataset id>.<language>.json` (ADR-0044, wave 15 amendment): one
 * dataset's indicator descriptions in English (`language` null), or a language's translations that differ from them.
 * Read through `LocatrixDataSource.descriptions()`, which joins both; same `generatedAt` as the catalog of its build.
 */
export interface CatalogDescriptions {
  readonly schemaVersion: number;
  readonly generatedAt: string;
  readonly datasetId: string;
  readonly language: string | null;
  /** Indicator id → description. */
  readonly descriptions: Readonly<Record<string, string>>;
}

/** One dataset's indicator descriptions in the build's language: indicator id → description. */
export type IndicatorDescriptions = Readonly<Record<string, string>>;

/**
 * `catalog-texts/<language>.json` (part `core`) and `<language>.details.json` (part `details`), ADR-0029 and ADR-0044:
 * English text → translation, only those that differ; any other text is shown in English. Loaded only off English;
 * `core/data/catalog-text.ts` applies them, so components only ever see texts in the build's language.
 */
export interface CatalogTexts {
  readonly schemaVersion: number;
  readonly generatedAt: string;
  readonly language: string;
  readonly part: CatalogTextsPart;
  readonly texts: Readonly<Record<string, string>>;
  /**
   * Part `core` only: the language's forms of the count units, keyed by the English unit (`{"units": {"one": "unitate",
   * "few": "unități", "other": "de unități"}}`); absent when none (older data).
   */
  readonly unitForms?: UnitForms;
}

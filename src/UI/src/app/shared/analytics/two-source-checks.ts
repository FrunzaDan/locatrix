import {
  CheckFinding,
  CheckPlace,
  CheckSide,
  CheckTests,
  ChecksArtifact,
} from '../../interfaces/checks';
import { pluralCategory } from '../../core/i18n/locale';
import { formatNumber } from '../../core/i18n/format';

/**
 * The two-source checks (ADR-0042, `checks.json`): findings about two published sources that count the same thing per
 * place. Never a value of a place: not ranked, not coloured better or worse; both periods always shown.
 */

/**
 * The artifact with its findings' texts in `language` (as `localiseCatalog`, ADR-0029): title and description from
 * `texts[language]`, looked up by the English text; a text without one stays English. The table itself is dropped.
 */
export function localiseChecks(artifact: ChecksArtifact, language: string): ChecksArtifact {
  const { texts, ...rest } = artifact;
  const table = texts?.[language];
  if (!table) {
    return rest;
  }
  const t = (text: string): string => table[text] ?? text;
  return {
    ...rest,
    findings: rest.findings.map((f) => ({
      ...f,
      title: t(f.title),
      description: t(f.description),
    })),
  };
}

/** The findings of one country, in the file's order. */
export function countryFindings(
  artifact: ChecksArtifact | undefined,
  countryCode: string,
): readonly CheckFinding[] {
  return artifact?.findings.filter((f) => f.countryCode === countryCode) ?? [];
}

/** The indicator ids a side sums: its indicator, then the ones added to it. */
export function sideIndicators(side: CheckSide): readonly string[] {
  return [side.indicatorId, ...(side.plus ?? [])];
}

/** The distinct places any test of a finding lists (a place in `b-only` is also in `b-above-a`). */
export function listedPlaces(finding: CheckFinding): number {
  return new Set(finding.tests.flatMap((t) => t.places.map((p) => p.geoId))).size;
}

/** A test's places by name (as the language sorts), so no order reads as a rank. */
export function placesByName(
  places: readonly CheckPlace[],
  nameOf: (geoId: string) => string,
  locale: string,
): CheckPlace[] {
  const collator = new Intl.Collator(locale);
  return [...places].sort(
    (a, b) => collator.compare(nameOf(a.geoId), nameOf(b.geoId)) || a.geoId.localeCompare(b.geoId),
  );
}

/** What a test lists, in words that name no side as wrong. */
export function testLabel(test: CheckTests): string {
  switch (test) {
    case 'b-above-a':
      return $localize`:Heading of a two-source check's list of places where the second source counts more than the official one@@checks.test.bAboveA:Places where source B counts more than source A`;
    case 'a-only':
      return $localize`:Heading of a two-source check's list of places where the official source counts some and the second none@@checks.test.aOnly:Places where source A counts some and source B none`;
    case 'b-only':
      return $localize`:Heading of a two-source check's list of places where the second source counts some and the official none@@checks.test.bOnly:Places where source B counts some and source A none`;
  }
}

/** "1 place listed", "87 places listed" (Romanian one / few / other, the last with "de"). */
export function placesListed(count: number): string {
  const n = formatNumber(count);
  switch (pluralCategory(count)) {
    case 'one':
      return $localize`:Count of places a two-source check lists, plural form "one"@@checks.count.listedOne:${n}:count: place listed`;
    case 'few':
      return $localize`:Count of places a two-source check lists, plural form "few" (Romanian 2–19; unused in English)@@checks.count.listedFew:${n}:count: places listed`;
    default:
      return $localize`:Count of places a two-source check lists, plural form "other" (Romanian 20+, with "de")@@checks.count.listedOther:${n}:count: places listed`;
  }
}

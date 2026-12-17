import { formatNumber } from '../../../core/i18n/format';
import { pluralCategory } from '../../../core/i18n/locale';
import { EvidenceGrade } from '../../../shared/analytics/evidence';
import { AppLink } from '../../../shared/url/app-links';
import { ControlVerdict } from '../links/links';
import { ExplainVerdict } from './explain-model';
import { Definition } from './relations-data';

/**
 * Texts of the Relations tab (area `relations`): what each computed reading is called. They say what was measured,
 * never a result about the world or a cause (ADR-0048 amendment, ADR-0091).
 */

/** The notes said on screen, in the CSV and under the PNG. */
export function relationNotes(appName: string): string[] {
  return [
    $localize`:Note of the Relations tab@@relations.note.places:These are patterns across places, not causes, and they say nothing about the people in them.`,
    $localize`:Note of the Relations tab; Spearman's rho computed on ranks@@relations.note.ranks:ρ is Spearman's rank correlation: it compares the order of the places on each indicator, so a steady rise or fall counts and a few extreme places do not pull it.`,
    $localize`:Note of the Relations tab on multiple comparisons@@relations.note.chance:A list made from many comparisons holds some strong-looking pairs by chance alone; the chance check of each row says how many to expect.`,
    $localize`:Note of the Relations tab; APP is the app's name@@relations.note.computed:Computed by ${appName}:app: in your browser from the published values; not published by the sources.`,
  ];
}

export function gradeLabel(grade: EvidenceGrade): string {
  switch (grade) {
    case 'robust':
      return $localize`:Evidence grade of a pattern, filter chip of the Relations tab@@relations.grade.robust:Robust`;
    case 'partly':
      return $localize`:Evidence grade of a pattern, filter chip of the Relations tab@@relations.grade.partly:Partly`;
    case 'explained':
      return $localize`:Evidence grade of a pattern (it vanishes or flips under a control), filter chip of the Relations tab@@relations.grade.explained:Explained by a control`;
    case 'fragile':
      return $localize`:Evidence grade of a pattern, filter chip of the Relations tab@@relations.grade.fragile:Fragile`;
    case 'definition':
      return $localize`:Evidence grade of a pattern (true by definition or a shared denominator), filter chip of the Relations tab@@relations.grade.definition:By definition`;
    default:
      return $localize`:Evidence grade of a pattern, filter chip of the Relations tab@@relations.grade.tooFew:Too few places`;
  }
}

/** A control's name (size, wealth, age); an unknown id is shown as it is. */
export function controlName(id: string): string {
  switch (id) {
    case 'size':
      return $localize`:Name of the size control of the Relations tab@@relations.control.size:Size`;
    case 'wealth':
      return $localize`:Name of the wealth control of the Relations tab@@relations.control.wealth:Wealth`;
    case 'age':
      return $localize`:Name of the age control of the Relations tab@@relations.control.age:Age`;
    default:
      return id;
  }
}

export function definitionLabel(definition: Definition): string {
  switch (definition) {
    case 'same-dataset':
      return $localize`:Why a pair of the Relations tab is true by definition@@relations.definition.sameDataset:Same dataset`;
    case 'same-family':
      return $localize`:Why a pair of the Relations tab is true by definition (two measures of one thing)@@relations.definition.sameFamily:Same measure`;
    default:
      return $localize`:Why a pair of the Relations tab is true by definition (one is computed from the other)@@relations.definition.sharedInput:Computed from the same values`;
  }
}

export function explainVerdictLabel(verdict: ExplainVerdict): string {
  switch (verdict) {
    case 'keeps':
      return $localize`:Explain mode of the Relations tab, what an indicator's partial rho says@@relations.explain.keeps:keeps a link with Y when the others are held equal`;
    case 'turns':
      return $localize`:Explain mode of the Relations tab, the partial rho has the other sign than the plain one@@relations.explain.turns:keeps a link of the other sign when the others are held equal`;
    default:
      return $localize`:Explain mode of the Relations tab, the partial rho is under 0.1@@relations.explain.loses:loses it when the others are held equal`;
  }
}

/** "+3 near-copies" on the button that shows them. */
export function nearCopiesLabel(n: number): string {
  const count = formatNumber(n);
  switch (pluralCategory(n)) {
    case 'one':
      return $localize`:Button of the Relations tab showing the rows that nearly copy the row above (one)@@relations.with.copiesOne:+${count}:n: near-copy`;
    case 'few':
      return $localize`:Button of the Relations tab showing the rows that nearly copy the row above (Romanian 2–19)@@relations.with.copiesFew:+${count}:n: near-copies`;
    default:
      return $localize`:Button of the Relations tab showing the rows that nearly copy the row above (many)@@relations.with.copiesOther:+${count}:n: near-copies`;
  }
}

/** Where a pair opens: Correlation 2D with X, Y and the level, or 3D with Z. */
export function pairLink(
  level: string,
  x: { datasetId: string; indicatorId: string; period: string },
  y: { datasetId: string; indicatorId: string; period: string },
  z?: { datasetId: string; indicatorId: string; period: string } | null,
): AppLink {
  const queryParams: Record<string, string> = {
    tab: z ? 'correlation3d' : 'correlation',
    x: `${x.datasetId}/${x.indicatorId}`,
    xperiod: x.period,
    y: `${y.datasetId}/${y.indicatorId}`,
    yperiod: y.period,
    level,
  };
  if (z) {
    queryParams['z'] = `${z.datasetId}/${z.indicatorId}`;
    queryParams['zperiod'] = z.period;
  }
  return { commands: ['/analytics'], queryParams };
}

/** The set with `key` added, or removed when it was in it. */
export function toggled(set: ReadonlySet<string>, key: string): ReadonlySet<string> {
  const next = new Set(set);
  if (next.has(key)) {
    next.delete(key);
  } else {
    next.add(key);
  }
  return next;
}

/** A control's verdict chip (the links' rule). */
export function verdictLabel(verdict: ControlVerdict): string {
  switch (verdict) {
    case 'holds':
      return $localize`:Chip, a Relations row keeps its strength under a control@@relations.with.holds:holds`;
    case 'weakens':
      return $localize`:Chip, a Relations row is weaker under a control@@relations.with.weakens:weakens`;
    case 'vanishes':
      return $localize`:Chip, a Relations row disappears under a control@@relations.with.vanishes:vanishes`;
    default:
      return $localize`:Chip, a Relations row reverses sign under a control@@relations.with.flips:flips`;
  }
}

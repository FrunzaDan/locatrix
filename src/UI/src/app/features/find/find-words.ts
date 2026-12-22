import { IndicatorDirection } from '../../interfaces/catalog';
import { FindOp, FindProblem, MAX_CONDITIONS } from './find-query';

/**
 * The words of the Find places page (UX wave 7, ADR-0080): each test of a condition, a condition in one line, and the
 * notices of an address that could not be used. "Best" or "worst" only where the catalog cites a direction; otherwise
 * highest and lowest.
 */

/** What the tests' words name: the country, the parents' level ("county"), the indicator's cited direction. */
export interface OpWords {
  readonly country: string;
  /** The parents' level in lower case ("county"); empty when the level has no parents. */
  readonly parentLevel: string;
  readonly direction?: IndicatorDirection;
}

/** A test as the condition's menu and its line say it ("above", "among the highest 10% of values"). */
export function opLabel(op: FindOp, words: OpWords): string {
  const { country, parentLevel, direction } = words;
  switch (op) {
    case 'gt':
      return $localize`:Test of a condition on the Find places page, a value above a number the reader types@@placeFinder.op.gt:above`;
    case 'lt':
      return $localize`:Test of a condition on the Find places page, a value below a number the reader types@@placeFinder.op.lt:below`;
    case 'gt-country':
      return $localize`:Test of a condition on the Find places page; country is the country's name@@placeFinder.op.gtCountry:above the value of ${country}:country:`;
    case 'lt-country':
      return $localize`:Test of a condition on the Find places page; country is the country's name@@placeFinder.op.ltCountry:below the value of ${country}:country:`;
    case 'gt-parent':
      return $localize`:Test of a condition on the Find places page, each place against the place it lies in; level is that place's level in lower case, e.g. county@@placeFinder.op.gtParent:above the value of its ${parentLevel}:level:`;
    case 'lt-parent':
      return $localize`:Test of a condition on the Find places page, each place against the place it lies in; level is that place's level in lower case, e.g. county@@placeFinder.op.ltParent:below the value of its ${parentLevel}:level:`;
    case 'top-tenth':
      return direction === 'higher-is-better'
        ? $localize`:Test of a condition on the Find places page for an indicator where higher is better (cited)@@placeFinder.op.topBest:among the best 10% (highest values)`
        : direction === 'lower-is-better'
          ? $localize`:Test of a condition on the Find places page for an indicator where lower is better (cited)@@placeFinder.op.topWorst:among the worst 10% (highest values)`
          : $localize`:Test of a condition on the Find places page for an indicator without a better side@@placeFinder.op.top:among the highest 10% of values`;
    case 'bottom-tenth':
      return direction === 'lower-is-better'
        ? $localize`:Test of a condition on the Find places page for an indicator where lower is better (cited)@@placeFinder.op.bottomBest:among the best 10% (lowest values)`
        : direction === 'higher-is-better'
          ? $localize`:Test of a condition on the Find places page for an indicator where higher is better (cited)@@placeFinder.op.bottomWorst:among the worst 10% (lowest values)`
          : $localize`:Test of a condition on the Find places page for an indicator without a better side@@placeFinder.op.bottom:among the lowest 10% of values`;
  }
}

/** A condition in one line: "Unemployment rate above 5 %", "Population among the highest 10% of values". */
export function conditionLine(indicator: string, op: string, value: string | null): string {
  return value
    ? $localize`:A condition of a search in one line; indicator is its name, test e.g. above, value the number with its unit@@placeFinder.condition.lineValue:${indicator}:indicator: ${op}:test: ${value}:value:`
    : $localize`:A condition of a search in one line; indicator is its name, test e.g. among the highest 10% of values@@placeFinder.condition.line:${indicator}:indicator: ${op}:test:`;
}

/** The conditions of a search joined with "and" (owner question Q5: "and" only). */
export function joinedWithAnd(lines: readonly string[]): string {
  const and = $localize`:Joins the conditions of a search, between two of them@@placeFinder.condition.and:and`;
  return lines.join(` ${and} `);
}

/** The notice of a part of the address that could not be used; `level` is the level shown instead. */
export function problemText(problem: FindProblem, level: string): string {
  switch (problem.kind) {
    case 'level': {
      const text = problem.text;
      return $localize`:Notice of a Find places link whose level is unknown; level is the level shown instead@@placeFinder.notice.level:“${text}:text:” is not a level with values; showing ${level}:level:.`;
    }
    case 'part': {
      const text = problem.text;
      return $localize`:Notice of a Find places link with a part that is not a condition@@placeFinder.notice.part:“${text}:text:” is not a condition; it was left out.`;
    }
    case 'indicator': {
      const text = problem.text;
      return $localize`:Notice of a Find places link naming an indicator the catalog does not have@@placeFinder.notice.indicator:“${text}:text:” is not an indicator of the catalog; it was left out.`;
    }
    case 'not-offered': {
      const text = problem.text;
      return $localize`:Notice of a Find places link naming an indicator that cannot be searched at the level; level is the level's plural in lower case@@placeFinder.notice.notOffered:“${text}:text:” cannot be searched by ${level}:level: (it is not published there, or it is sensitive, a category or modelled); it was left out.`;
    }
    case 'op': {
      const text = problem.text;
      return $localize`:Notice of a Find places link whose test is unknown or not published for the indicator@@placeFinder.notice.op:“${text}:text:”: this test is unknown or cannot be made for this indicator; it was left out.`;
    }
    case 'value': {
      const text = problem.text;
      return $localize`:Notice of a Find places link whose condition lacks a usable number@@placeFinder.notice.value:“${text}:text:” has no usable number; it was left out.`;
    }
    case 'forbidden': {
      const text = problem.text;
      return $localize`:Notice of a Find places link pairing crime counts with census identity or election values, which is never offered (ADR-0048)@@placeFinder.notice.forbidden:“${text}:text:” cannot be combined with the other conditions; it was left out.`;
    }
    case 'too-many': {
      const max = MAX_CONDITIONS;
      const count = problem.count;
      return $localize`:Notice of a Find places link with more conditions than the page takes; max is 5, count how many were left out@@placeFinder.notice.tooMany:A search takes at most ${max}:max: conditions; ${count}:count: more were left out.`;
    }
  }
}

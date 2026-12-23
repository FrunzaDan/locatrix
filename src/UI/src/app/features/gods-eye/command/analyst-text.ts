import { lowerFirst } from '../../../core/i18n/text';
import { formatNumber } from '../../../core/i18n/format';
import { pluralCategory } from '../../../core/i18n/locale';
import { AnalystQuestion, MAX_RANKED, QuestionProblem } from './analyst-parser';

/** The command box's lines for analyst questions and why a question asks nothing (wave C, ADR-0075). */

/** A question's line in the list: what picking it asks, and a muted detail (the place's county, the dataset). */
export function questionLine(question: AnalystQuestion): {
  readonly text: string;
  readonly detail: string;
} {
  const year = (text: string, y: string | null) => (y ? `${text}, ${y}` : text);
  switch (question.kind) {
    case 'count': {
      const layer = question.layer.title;
      const text =
        question.where.kind === 'view'
          ? $localize`:Command box line, a question counting a layer's points in the map shown; layer is its title@@analyst.line.countView:Count ${layer}:layer: in view`
          : $localize`:Command box line, a question counting a layer's points in a place; layer is its title, place the place's name@@analyst.line.countPlace:Count ${layer}:layer: in ${question.where.place.label}:place:`;
      return {
        text: year(text, question.year),
        detail: question.where.kind === 'place' ? question.where.place.detail : '',
      };
    }
    case 'rank': {
      const n = question.n;
      const places = afterCount(n, question.level ? lowerFirst(question.level.plural) : PLACES());
      const indicator = question.indicator.label;
      const text =
        n === 1
          ? firstLine(question.end, question.level?.name ?? null, indicator)
          : question.end === 'top'
            ? $localize`:Command box line, a question listing the first places of a ranking; n is how many, places a level's plural (counties)@@analyst.line.top:Top ${n}:n: ${places}:places: by ${indicator}:indicator:`
            : $localize`:Command box line, a question listing the last places of a ranking; n is how many, places a level's plural (counties)@@analyst.line.bottom:Bottom ${n}:n: ${places}:places: by ${indicator}:indicator:`;
      return { text: year(text, question.year), detail: question.indicator.group };
    }
    case 'value':
      return {
        text: year(
          $localize`:Command box line, a question asking an indicator's value in a place@@analyst.line.value:${question.indicator.label}:indicator: of ${question.place.label}:place:`,
          question.year,
        ),
        detail: question.indicator.group,
      };
    case 'nearest':
      return question.from.kind === 'view'
        ? {
            text: $localize`:Command box line, a question finding a layer's points nearest to the middle of the map shown; layer is its title@@analyst.line.nearestView:Nearest ${question.layer.title}:layer: to the centre of the view`,
            detail: '',
          }
        : {
            text: $localize`:Command box line, a question finding a layer's points nearest to a place; layer is its title@@analyst.line.nearestPlace:Nearest ${question.layer.title}:layer: to ${question.from.place.label}:place:`,
            detail: question.from.place.detail,
          };
    case 'compare': {
      const [a, b] = question.places;
      return {
        text: year(
          $localize`:Command box line, a question comparing two places by an indicator; first and second are places' names@@analyst.line.compare:Compare ${a.label}:first: and ${b.label}:second: by ${question.indicator.label}:indicator:`,
          question.year,
        ),
        detail: question.indicator.group,
      };
    }
  }
}

/** The line of a ranking question for one place. */
function firstLine(end: 'top' | 'bottom', level: string | null, indicator: string): string {
  if (level === null) {
    return end === 'top'
      ? $localize`:Command box line, a question asking the first place of a ranking@@analyst.line.topOne:Top place by ${indicator}:indicator:`
      : $localize`:Command box line, a question asking the last place of a ranking@@analyst.line.bottomOne:Bottom place by ${indicator}:indicator:`;
  }
  const place = lowerFirst(level);
  return end === 'top'
    ? $localize`:Command box line, a question asking the first place of a ranking; place is a level's name (county)@@analyst.line.topOneLevel:Top ${place}:place: by ${indicator}:indicator:`
    : $localize`:Command box line, a question asking the last place of a ranking; place is a level's name (county)@@analyst.line.bottomOneLevel:Bottom ${place}:place: by ${indicator}:indicator:`;
}

/** A level's plural as it follows the number `n`: Romanian puts "de" after 20 and up ("25 de județe"). */
export function afterCount(n: number, places: string): string {
  return pluralCategory(n) === 'other'
    ? $localize`:A level's plural (counties) after a number of the plural category "other" (English 0, 2+; Romanian 20+, which takes "de")@@analyst.placesAfterCount:${places}:places:`
    : places;
}

const PLACES = () =>
  $localize`:In a command box line when a ranking question names no level (Top 5 places by Population)@@analyst.line.places:places`;

/** Why a question asks nothing; `usage` is how the question is typed after its first word. */
export function questionProblemText(problem: QuestionProblem, how: string): string {
  if (problem.kind === 'expecting') {
    return $localize`:Command box, a question typed without its subject yet; how is the question's form (count ‹layer› [in ‹place›])@@analyst.problem.expecting:Ask it as: ${how}:how:`;
  }
  if (problem.kind === 'noCount') {
    return $localize`:Command box, a ranking question asks for 0 places; max is the most a ranking lists@@analyst.problem.noCount:Ask for 1 to ${formatNumber(MAX_RANKED)}:max: places.`;
  }
  const text = problem.text;
  const closest = problem.closest.map((c) => `“${c}”`).join(', ');
  const named = (() => {
    switch (problem.what) {
      case 'layer':
        return $localize`:Command box, a question names a map layer that matches nothing; text is what was typed@@analyst.problem.layer:No layer named “${text}:text:”.`;
      case 'indicator':
        return $localize`:Command box, a question names an indicator that matches nothing; text is what was typed@@analyst.problem.indicator:No indicator named “${text}:text:”.`;
      case 'place':
        return $localize`:Command box, a question names a place that matches nothing; text is what was typed@@analyst.problem.place:No place named “${text}:text:”.`;
      case 'level':
        return $localize`:Command box, a ranking question names a level that matches nothing; text is what was typed@@analyst.problem.level:No level named “${text}:text:”.`;
    }
  })();
  return closest
    ? `${named} ${$localize`:Command box, after a name that matches nothing; names are the closest names, quoted and comma-separated@@analyst.problem.closest:Closest: ${closest}:names:.`}`
    : named;
}

/** Said of a count while the reader has kinds of the layer switched off: the answer is about the whole layer. */
export const EVERY_KIND = $localize`:Note of an answer that counts a map layer's points while some of its kinds are switched off in the legend@@overlayKinds.answerAll:Every kind is counted, also those switched off on the map.`;

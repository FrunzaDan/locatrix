import { IconName } from '../../core/config/icons.constants';
import { shownDelta } from '../../core/i18n/format';
import { MoverWord } from '../../shared/analytics/dashboard-movers';
import {
  comparisonText,
  referenceScale,
  ScaleReference,
  referenceVerdictClass,
  verdictIcon,
  verdictOf,
} from '../../shared/colour/color-scale';

/** How the dashboard's bar lists are rated: the colour, words and icon of each bar. */

/**
 * Rates a list's values like the map does: colour from the reference scale over every value, the comparison in words,
 * its icon and icon colour. Undefined without a reference.
 */
export function rating(
  values: readonly number[],
  reference: ScaleReference | undefined,
):
  | ((value: number) => {
      color: string;
      verdict: ReturnType<typeof verdictOf>;
      text: string;
      icon: IconName | null;
      tone: string;
    })
  | undefined {
  if (!reference || values.length === 0) {
    return undefined;
  }
  const scale = referenceScale(values, reference);
  return (value) => {
    const verdict = verdictOf(value, reference.value, reference.direction);
    return {
      color: scale.colorFor(value),
      verdict,
      text: comparisonText(verdict, reference),
      icon: verdictIcon(verdict, reference.sense),
      tone: referenceVerdictClass(verdict, reference),
    };
  };
}

/**
 * The rating of a change listed by its size ("Fastest population growth"). Without a better side its arrow says which
 * way the value went, as the number beside it does ("−0.5 %" never stands beside an arrow up); that it is above or
 * below the average change stays in the colour and the words. With a better side the thumbs stay.
 */
export function changeRating<R extends { readonly text: string; readonly icon: IconName | null }>(
  change: number,
  rated: R,
  arrows: boolean,
): R {
  if (!arrows) {
    return rated;
  }
  const shown = shownDelta(change);
  const word: MoverWord = shown > 0 ? 'up' : shown < 0 ? 'down' : 'same';
  return { ...rated, icon: moverIcon(word), text: `${moverText(word)}. ${rated.text}` };
}

/** What a screen reader hears beside a mover's bar. */
export function moverText(word: MoverWord): string {
  switch (word) {
    case 'better':
      return $localize`:A change for the better, for an indicator with a better side@@dashboard.movers.better:Change for the better`;
    case 'worse':
      return $localize`:A change for the worse, for an indicator with a better side@@dashboard.movers.worse:Change for the worse`;
    case 'up':
      return $localize`:A value that went up, for an indicator without a better side@@dashboard.movers.up:Went up`;
    case 'down':
      return $localize`:A value that went down, for an indicator without a better side@@dashboard.movers.down:Went down`;
    default:
      return $localize`:A value that did not change@@dashboard.movers.same:No change`;
  }
}

/** Thumbs say better or worse; arrows only say up or down. */
export function moverIcon(word: MoverWord): IconName | null {
  switch (word) {
    case 'better':
      return 'thumb_up';
    case 'worse':
      return 'thumb_down';
    case 'up':
      return 'arrow_upward';
    case 'down':
      return 'arrow_downward';
    default:
      return null;
  }
}

/** Red only for worse; a fall of an indicator without a better side is ochre, never red. */
export function moverTone(word: MoverWord): string {
  switch (word) {
    case 'better':
      return 'lx-verdict-better';
    case 'worse':
      return 'lx-verdict-worse';
    case 'up':
      return 'lx-verdict-better';
    case 'down':
      return 'lx-verdict-lower';
    default:
      return '';
  }
}

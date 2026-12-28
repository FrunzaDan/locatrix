import { WordList, wordList } from './command-match';

/** The words between the parts of a question (lower case, folded; a word may be two, "the view"). */
export interface AnalystWords {
  /** Before a place or the view a layer is counted in ("in"). */
  readonly in: WordList;
  /** Between an indicator and its place ("of", "in"). */
  readonly of: WordList;
  /** Before the indicator places are ranked or compared by ("by"). */
  readonly by: WordList;
  /** Before the place the nearest feature is measured from ("to", "from"). */
  readonly to: WordList;
  /** Between the two places compared ("and"). */
  readonly and: WordList;
  /** The view shown, as a place ("view", "here"). */
  readonly view: WordList;
  /** After "draw": the two shapes. */
  readonly circle: WordList;
  readonly polygon: WordList;
  /** After "pins": empty the list. */
  readonly clear: WordList;
  /** Left out before a name ("the population"). */
  readonly article: WordList;
  /** Left out between a number and what it counts ("20 de județe"). */
  readonly afterNumber: WordList;
}

/** The words of the build's language (the Romanian ones are in `analyst.ro.xlf`). */
export const ANALYST_WORDS: AnalystWords = {
  in: wordList(
    $localize`:Words in a question of the command box before the place or the view a layer is counted in (count stations in Cluj), comma-separated@@analyst.words.in:in, inside, within`,
  ),
  of: wordList(
    $localize`:Words in a question of the command box between an indicator and its place (population of Cluj), comma-separated@@analyst.words.of:of, in, for, at`,
  ),
  by: wordList(
    $localize`:Words in a question of the command box before the indicator places are ranked or compared by (top 5 counties by population), comma-separated@@analyst.words.by:by`,
  ),
  to: wordList(
    $localize`:Words in a question of the command box before the place the nearest feature is measured from (nearest hospital to Cluj), comma-separated@@analyst.words.to:to, from, near`,
  ),
  and: wordList(
    $localize`:Words in a question of the command box between the two places compared (compare Cluj and Iași), comma-separated@@analyst.words.and:and, with, vs, &`,
  ),
  view: wordList(
    $localize`:Words in a question of the command box naming the part of the map shown on screen (count stations in view, nearest station to here), comma-separated@@analyst.words.view:view, the view, here, this view`,
  ),
  circle: wordList(
    $localize`:Words after the command box's draw command for a circle, comma-separated, the first one shown in the help@@analyst.words.circle:circle, radius`,
  ),
  polygon: wordList(
    $localize`:Words after the command box's draw command for a polygon, comma-separated, the first one shown in the help@@analyst.words.polygon:polygon, shape, area`,
  ),
  clear: wordList(
    $localize`:Words after the command box's pins command that empty the watch list, comma-separated, the first one shown in the help@@analyst.words.clear:clear, empty, remove all`,
  ),
  article: wordList(
    $localize`:Words left out before a layer's or an indicator's name in a question of the command box (what is the population of Cluj), comma-separated@@analyst.words.article:the`,
  ),
  afterNumber: wordList(
    $localize`:Words left out between the number and the level in a ranking question of the command box (top 20 of the counties), comma-separated@@analyst.words.afterNumber:of, of the`,
  ),
};

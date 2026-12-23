import { formatNumber } from '../../../core/i18n/format';
import { pluralCategory } from '../../../core/i18n/locale';
import { ColorTheme } from '../../../core/theme/palette';
import { IconMatch } from '../../../shared/indicators/thing-icons';
import { IconTable, LookItem } from './icon-gallery';

/** The words of the icon gallery that depend on data. */

export function themeName(theme: ColorTheme): string {
  return theme === 'light'
    ? $localize`:Icon gallery, a sample drawn in the light theme@@iconGallery.theme.light:Light`
    : $localize`:Icon gallery, a sample drawn in the dark theme@@iconGallery.theme.dark:Dark`;
}

/** Where an icon came from. */
export function whyText(match: IconMatch): string {
  switch (match.reason) {
    case 'declared':
      return $localize`:Icon gallery, why something has its icon@@iconGallery.why.declared:Named in the catalog`;
    case 'word':
      if (match.ofDataset) {
        return $localize`:Icon gallery, why an indicator has its icon; the word is an English one from the app's table@@iconGallery.why.datasetWord:By the word “${match.word ?? ''}:word:” in its dataset's id`;
      }
      return $localize`:Icon gallery, why something has its icon; the word is an English one from the app's table@@iconGallery.why.word:By the word “${match.word ?? ''}:word:”`;
    case 'category':
      return $localize`:Icon gallery, why something has its icon@@iconGallery.why.category:Its category's icon, as no word matches`;
    default:
      return $localize`:Icon gallery, a map point without an icon@@iconGallery.why.none:No icon, as nothing names one`;
  }
}

/** What is wrong with an entry of "Needs a look". */
export function problemText(item: LookItem): string {
  switch (item.problem) {
    case 'unknown':
      return $localize`:Icon gallery, needs a look@@iconGallery.look.unknown:The catalog names the icon “${item.missing ?? ''}:icon:”, which the app does not have.`;
    case 'unknownFeed':
      return $localize`:Icon gallery, needs a look; a live feed of a kind the app cannot read@@iconGallery.look.unknownFeed:The app cannot read live feeds of the kind “${item.missing ?? ''}:feed:”.`;
    case 'noCategoryIcon':
      return $localize`:Icon gallery, needs a look; a data category@@iconGallery.look.noCategoryIcon:This category has no icon in the app.`;
    case 'plain':
      return $localize`:Icon gallery, needs a look; points of a map layer@@iconGallery.look.plain:Drawn as plain points, as nothing names an icon.`;
    case 'category':
      return $localize`:Icon gallery, needs a look; a map layer in lists@@iconGallery.look.category:Shows its category's icon in lists, as nothing names one of its own.`;
  }
}

export function tableName(table: IconTable): string {
  switch (table) {
    case 'thing':
      return $localize`:Icon gallery, one of the tables that use an icon, before its words@@iconGallery.table.thing:Things on the map`;
    case 'topic':
      return $localize`:Icon gallery, one of the tables that use an icon, before its words@@iconGallery.table.topic:Topics`;
    case 'category':
      return $localize`:Icon gallery, one of the tables that use an icon, before its words@@iconGallery.table.category:Categories`;
    case 'live':
      return $localize`:Icon gallery, one of the tables that use an icon, before its words@@iconGallery.table.live:Live feeds`;
    case 'transit':
      return $localize`:Icon gallery, one of the tables that use an icon, before its words@@iconGallery.table.transit:City transport`;
    case 'catalog':
      return $localize`:Icon gallery, one of the tables that use an icon, before its words@@iconGallery.table.catalog:Named in the catalog`;
  }
}

/** "3 uses" in the plural form of the language. */
export function usesText(count: number): string {
  if (count === 0) {
    return $localize`:Icon gallery, an icon in none of the tables; a page's own code may draw it@@iconGallery.uses.none:In no table`;
  }
  const n = formatNumber(count);
  switch (pluralCategory(count)) {
    case 'one':
      return $localize`:Icon gallery, how many table entries use an icon, plural form "one"@@iconGallery.uses.one:${n}:count: use`;
    case 'few':
      return $localize`:Icon gallery, how many table entries use an icon, plural form "few" (Romanian 2–19; unused in English)@@iconGallery.uses.few:${n}:count: uses`;
    default:
      return $localize`:Icon gallery, how many table entries use an icon, plural form "other" (Romanian 20+, with "de")@@iconGallery.uses.other:${n}:count: uses`;
  }
}

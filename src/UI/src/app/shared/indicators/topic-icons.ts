import { IconName } from '../../core/config/icons.constants';
import { categoryIcon } from './data-icons';
import { IconMatch, singular, thingIcon } from './thing-icons';

/**
 * What an indicator counts, as a picture: doctors, dwellings, roads. More telling than its category's icon where a list
 * mixes topics or stays within one category. To cover a new topic add its word here (`npm run icons:add -- <name>`
 * brings a new icon in); things that are also on the maps (hospital, pharmacy, train) come from `THING_ICONS`.
 *
 * The words are plain English parts of the catalog's indicator and concept ids, never a whole id, a country's or a
 * source's. Some topics have no word on purpose and keep their category's icon: deaths, crime, identity, votes. None of
 * the icons says better or worse.
 */
export const TOPIC_ICONS: Readonly<Record<string, IconName>> = {
  // First the words that say more than the ones they stand beside ("electric cars", "family doctors' income").
  permit: 'construction',
  electric: 'electric_car',
  hybrid: 'electric_car',
  charging: 'ev_station',
  spend: 'payments',
  spending: 'payments',
  turnover: 'payments',
  income: 'payments',
  earning: 'payments',
  wage: 'payments',
  salary: 'payments',
  pension: 'savings',
  // Health
  dentist: 'dentistry',
  dental: 'dentistry',
  doctor: 'stethoscope',
  nurse: 'stethoscope',
  pharmacist: 'local_pharmacy',
  laboratory: 'science',
  lab: 'science',
  bed: 'bed',
  // Tourism and culture
  ski: 'downhill_skiing',
  restaurant: 'restaurant',
  food: 'restaurant',
  accommodation: 'hotel',
  hotel: 'hotel',
  tourist: 'luggage',
  library: 'menu_book',
  museum: 'museum',
  performance: 'theater_comedy',
  performing: 'theater_comedy',
  // People
  creche: 'child_care',
  children: 'child_care',
  birth: 'child_care',
  marriage: 'favorite',
  ageing: 'elderly',
  // Learning ("kindergartens and schools" are schools)
  school: 'school',
  pupil: 'school',
  teacher: 'school',
  student: 'school',
  university: 'school',
  // Homes and networks
  dwelling: 'home',
  sewer: 'plumbing',
  gas: 'mode_heat',
  heat: 'mode_heat',
  water: 'water_drop',
  // Firms and work
  enterprise: 'store',
  firm: 'store',
  supermarket: 'store',
  employee: 'work',
  staff: 'work',
  // Land, weather
  farmland: 'agriculture',
  agricultural: 'agriculture',
  agriculture: 'agriculture',
  arable: 'agriculture',
  farming: 'agriculture',
  crop: 'agriculture',
  pasture: 'agriculture',
  hayfield: 'agriculture',
  vineyard: 'agriculture',
  orchard: 'agriculture',
  forest: 'forest',
  timber: 'forest',
  green: 'park',
  protected: 'park',
  precipitation: 'rainy',
  rain: 'rainy',
  frost: 'ac_unit',
  hot: 'sunny',
  // Getting around
  airport: 'flight',
  aircraft: 'flight',
  air: 'flight',
  waterway: 'directions_boat',
  sea: 'directions_boat',
  freight: 'local_shipping',
  car: 'directions_car',
  motorway: 'road',
  expressway: 'road',
  bypass: 'road',
  street: 'road',
  railway: 'train',
};

/**
 * Words that turn the others round ("infant deaths per live birth", "non-agricultural land"): a picture of the other
 * word would be wrong, or cruel, so the category's stands.
 */
const NO_PICTURE: ReadonlySet<string> = new Set([
  'death',
  'mortality',
  'divorce',
  'violence',
  'non',
  'less',
]);

/** Words that mean their picture only in these categories: a firm's birth is no child, primary care is no school. */
const ONLY_IN: Readonly<Record<string, readonly string[]>> = {
  birth: ['demographics'],
  enterprise: ['economy'],
  primary: ['education'],
  farming: ['economy', 'land'],
  staff: ['economy', 'labour'],
  // A school's medical practice is a practice.
  school: ['education', 'labour'],
  student: ['education', 'labour'],
  children: ['demographics', 'education'],
  heat: ['infrastructure'],
  green: ['infrastructure', 'environment'],
  air: ['transport'],
  // Electric heating is no car, a power plant's fuel no petrol pump.
  electric: ['transport'],
  fuel: ['transport'],
  // A stage of works on the maps; in an indicator also a kind of health care.
  rehabilitation: [],
  population: ['demographics', 'labour'],
  agricultural: ['land', 'environment', 'economy'],
};

/** Money spent on a thing is not the thing: these rows keep their category's one picture. */
const ALWAYS_CATEGORY: ReadonlySet<string> = new Set(['public-money']);

/** Words that say nothing about a dataset's other indicators: one on green space also has the built-up area it is a share of. */
const OWN_ID_ONLY: ReadonlySet<string> = new Set(['green']);

const found = new Map<string, IconMatch | null>();

/**
 * The icon of what an indicator or concept id names; null when no word of it is in the tables. `category` settles the
 * words that mean something else elsewhere; without one (a concept) every word counts.
 */
export function topicIcon(id: string, category?: string | null): IconName | null {
  return topicMatch(id, category)?.icon ?? null;
}

/** As {@link topicIcon}, with the word that decided. */
function topicMatch(id: string, category?: string | null): IconMatch | null {
  if (category && ALWAYS_CATEGORY.has(category)) {
    return null;
  }
  const key = `${category ?? ''}/${id}`;
  let match = found.get(key);
  if (match === undefined) {
    match = matchIn(id, category ?? null);
    found.set(key, match);
  }
  return match;
}

/** The words of an id that have a picture in `category`, singular; none when a word turns the others round. */
function picturesIn(id: string, category: string | null): readonly string[] {
  const words = wordsOf(id);
  return words.some((w) => NO_PICTURE.has(w))
    ? []
    : words.filter(
        (w) =>
          (Object.hasOwn(TOPIC_ICONS, w) || thingIcon(w) !== null) &&
          (category === null || !Object.hasOwn(ONLY_IN, w) || ONLY_IN[w].includes(category)),
      );
}

function wordsOf(id: string): readonly string[] {
  return [...new Set(id.split(/[-_]/).flatMap((w) => [w, singular(w)]))];
}

function matchIn(id: string, category: string | null): IconMatch | null {
  const words = picturesIn(id, category);
  const topic = Object.keys(TOPIC_ICONS).find((w) => words.includes(w));
  const word = topic ?? words[0];
  const icon = topic ? TOPIC_ICONS[topic] : thingIcon(word);
  return icon ? { icon, reason: 'word', word } : null;
}

/**
 * What the dataset is about, for an indicator whose own id names nothing. Only a dataset that names one thing says it
 * ("school labs and gyms" does not), and never for an id with a word that turns the others round.
 */
function datasetMatch(
  datasetId: string,
  indicatorId: string,
  category: string | null,
): IconMatch | null {
  const words = picturesIn(datasetId, category).filter((w) => !OWN_ID_ONLY.has(w));
  const icons = new Set(words.map((w) => topicMatch(w, category)?.icon));
  const match = icons.size === 1 ? topicMatch(words[0], category) : null;
  return match && !wordsOf(indicatorId).some((w) => NO_PICTURE.has(w))
    ? { ...match, ofDataset: true }
    : null;
}

/** The icon of an indicator and why: its topic's word, else its dataset's when given, else its category's. */
export function explainIndicator(
  indicatorId: string | null | undefined,
  category: string | null | undefined,
  datasetId?: string | null,
): IconMatch & { readonly icon: IconName } {
  const topic = indicatorId
    ? (topicMatch(indicatorId, category) ??
      (datasetId ? datasetMatch(datasetId, indicatorId, category ?? null) : null))
    : null;
  return topic?.icon
    ? { ...topic, icon: topic.icon }
    : { icon: categoryIcon(category), reason: 'category' };
}

/** The icon of an indicator beside its name: its topic's, else its dataset's, else its category's. */
export function indicatorIcon(
  indicatorId: string | null | undefined,
  category: string | null | undefined,
  datasetId?: string | null,
): IconName {
  return explainIndicator(indicatorId, category, datasetId).icon;
}

import { IconName } from '../../../core/config/icons.constants';
import { NavItem } from '../../../core/config/nav-items.constants';
import { PageTab } from '../../../core/stores/page-tabs.service';
import { GeoEntity } from '../../../interfaces/geography';
import { ConceptSummary } from '../../../shared/knowledge/concepts';
import { categoryLink, datasetLink, exploreLink, placeLink } from '../../../shared/url/app-links';
import { RecentItem } from '../recent-items';

/**
 * The results of the command palette (UX wave 3, ADR-0079): what each one shows and where it leads. Pure builders, so
 * the component only reads the stores and the specs need none.
 */

/** What a result is; `clear` is the "Clear recent" option. */
export type PaletteKind =
  'tab' | 'place' | 'concept' | 'indicator' | 'dataset' | 'category' | 'page' | 'clear';

/** Router commands, query and fragment (the shape of `AppLink` and of a page tab's link). */
export interface PaletteLink {
  readonly commands: readonly string[];
  readonly queryParams?: Readonly<Record<string, string | null>>;
  readonly fragment?: string;
}

/** One result. */
export interface PaletteHit {
  readonly kind: PaletteKind;
  /** Unique within the palette: `<kind>:<id>`. */
  readonly key: string;
  /** A place's, concept's, dataset's or category's id, `<dataset id>/<indicator id>`, a page's path or a tab's id. */
  readonly id: string;
  readonly name: string;
  /** Muted text after the name: a place's level and parent, a dataset's category, an indicator's dataset. */
  readonly detail: string;
  /** Where Enter or a click goes; null for an option that acts in the palette (`clear`). */
  readonly link: PaletteLink | null;
  /** Where Shift+Enter goes (an indicator: Explore). */
  readonly secondary?: PaletteLink;
  /** A page's keys (`g`, `d`), shown after its name. */
  readonly keys?: readonly string[];
}

/**
 * The icon of the kinds that have one picture; the others show what they are about (the component's `iconOf`).
 * Decoration: the group label names the kind.
 */
export const PALETTE_ICONS: Readonly<
  Record<Exclude<PaletteKind, 'concept' | 'indicator' | 'dataset' | 'category'>, IconName>
> = {
  tab: 'chevron_right',
  place: 'location_on',
  page: 'arrow_forward',
  clear: 'close',
};

export function placeHit(entity: GeoEntity, levelName: string, parentName?: string): PaletteHit {
  return {
    kind: 'place',
    key: `place:${entity.id}`,
    id: entity.id,
    name: entity.name,
    detail: parentName ? `${levelName} · ${parentName}` : levelName,
    link: placeLink(entity.id),
  };
}

export function datasetHit(id: string, title: string, categoryName: string): PaletteHit {
  return {
    kind: 'dataset',
    key: `dataset:${id}`,
    id,
    name: title,
    detail: categoryName,
    link: datasetLink(id),
  };
}

/** A thing that is measured (ADR-0100), found once: it opens where its versions and sources are listed. */
export function conceptHit(
  concept: Pick<ConceptSummary, 'id' | 'name' | 'link'>,
  detail: string,
): PaletteHit {
  return {
    kind: 'concept',
    key: `concept:${concept.id}`,
    id: concept.id,
    name: concept.name,
    detail,
    link: concept.link,
  };
}

/** An indicator opens its dataset at the indicator; Shift+Enter (or the preview's link) opens it in Explore. */
export function indicatorHit(
  datasetId: string,
  datasetTitle: string,
  indicatorId: string,
  name: string,
): PaletteHit {
  const id = `${datasetId}/${indicatorId}`;
  return {
    kind: 'indicator',
    key: `indicator:${id}`,
    id,
    name,
    detail: datasetTitle,
    link: datasetLink(datasetId, indicatorId),
    secondary: exploreLink({ datasetId, indicatorId }),
  };
}

export function categoryHit(id: string, name: string, detail: string): PaletteHit {
  return { kind: 'category', key: `category:${id}`, id, name, detail, link: categoryLink(id) };
}

export function pageHit(item: NavItem, goKey: string): PaletteHit {
  return {
    kind: 'page',
    key: `page:${item.path}`,
    id: item.path,
    name: item.label,
    detail: '',
    link: { commands: [item.path] },
    keys: item.shortcutKey ? [goKey, item.shortcutKey] : undefined,
  };
}

export function tabHit(tab: PageTab): PaletteHit {
  return {
    kind: 'tab',
    key: `tab:${tab.id}`,
    id: tab.id,
    name: tab.label,
    detail: '',
    link: tab.link,
  };
}

/** The "Clear recent" option at the end of the recent results. */
export function clearHit(label: string): PaletteHit {
  return { kind: 'clear', key: 'clear:recent', id: 'recent', name: label, detail: '', link: null };
}

/** What choosing `hit` adds to the recent list; null for kinds that are not remembered. */
export function recentOf(hit: PaletteHit): RecentItem | null {
  switch (hit.kind) {
    case 'place':
    case 'concept':
    case 'dataset':
    case 'indicator':
    case 'category':
      return { kind: hit.kind, id: hit.id };
    default:
      return null;
  }
}

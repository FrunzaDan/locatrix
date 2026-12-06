import { categoryIcon } from '../../shared/indicators/data-icons';
import { SectionNavItem } from './place-section-nav.component';
import { SectionView } from './place-page.views';

/** The page's table of contents: the headings that are on the page now, in page order. */
export function placeNavItems(page: {
  readonly hasPlace: boolean;
  readonly isCountry: boolean;
  readonly sections: readonly SectionView[];
  readonly hasChecks: boolean;
  readonly hasChildren: boolean;
}): SectionNavItem[] {
  if (!page.hasPlace) {
    return [];
  }
  const items: SectionNavItem[] = [
    {
      id: 'place-headlines',
      icon: 'leaderboard',
      label: $localize`:Table of contents of a place's page, the headline values@@placeUx.nav.headlines:Headlines`,
    },
  ];
  if (!page.isCountry) {
    items.push({
      id: 'place-stand-out',
      icon: 'military_tech',
      label: $localize`:Table of contents of a place's page, where the place stands out@@placeUx.nav.standOut:Stands out`,
    });
  }
  for (const c of page.sections) {
    items.push({ id: `place-category-${c.id}`, icon: categoryIcon(c.id), label: c.name });
  }
  if (page.hasChecks) {
    items.push({
      id: 'place-two-sources',
      icon: 'compare_arrows',
      label: $localize`:Table of contents of a place's page, the two-source checks@@placeUx.nav.twoSources:Two sources`,
    });
  }
  items.push({
    id: 'place-neighbours',
    icon: 'pin_drop',
    label: $localize`:Table of contents of a place's page, the neighbouring places@@placeUx.nav.neighbours:Neighbours`,
  });
  if (page.hasChildren) {
    items.push({
      id: 'place-children',
      icon: 'apartment',
      label: $localize`:Table of contents of a place's page, the places inside it@@placeUx.nav.inside:Places inside`,
    });
  }
  items.push(
    {
      id: 'place-gaps',
      icon: 'inbox',
      label: $localize`:Table of contents of a place's page, the datasets without a value@@placeUx.nav.gaps:Data gaps`,
    },
    {
      id: 'place-sources',
      icon: 'link',
      label: $localize`:Table of contents of a place's page, sources and licences@@placeUx.nav.sources:Sources`,
    },
    {
      id: 'place-downloads',
      icon: 'download',
      label: $localize`:Table of contents of a place's page, the downloads@@placeUx.nav.downloads:Downloads`,
    },
  );
  return items;
}

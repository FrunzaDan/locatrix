import { inject, InjectionToken, Injector } from '@angular/core';
import { GeographyStore } from '../../core/stores/geography-store.service';

/** A place's parent's name for its hover card, unless the parent is the country (a county's card says nothing more). */
export function parentNameOf(
  geography: Pick<GeographyStore, 'entity'>,
): (id: string) => string | undefined {
  return (id) => {
    const parent = geography.entity(geography.entity(id)?.parentId ?? '');
    return parent?.parentId ? parent.name : undefined;
  };
}

/**
 * The parent-name lookup the shared map and charts put on their hover cards. The geography store is fetched only when a
 * card first asks, so a component that never shows a card (or a test without the data source) does not need it.
 */
export const PARENT_NAME = new InjectionToken<(id: string) => string | undefined>('PARENT_NAME', {
  providedIn: 'root',
  factory: () => {
    const injector = inject(Injector);
    let lookup: ((id: string) => string | undefined) | undefined;
    return (id) => (lookup ??= parentNameOf(injector.get(GeographyStore)))(id);
  },
});

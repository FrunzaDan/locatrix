import { inject } from '@angular/core';
import { CanActivateFn, RedirectCommand, Router, UrlSegment } from '@angular/router';
import { catchError, map, Observable, of, take } from 'rxjs';
import { LocatrixDataSource } from '../data/data-source.service';
import { currentDatasetId, formerIds, namesIds, rewriteQuery } from './former-ids';

/**
 * Opens a link that names a former dataset or overlay id (ADR-0063) at the current ids: before the page is made, the
 * link's ids are looked up in the catalog (`former-ids.ts`) and, when one changed, the router goes to the same page with
 * the current ids instead, replacing the address (no history entry), so the page never sees an old id. A link without
 * any id parameter passes at once, without waiting for the catalog; so does any link when the catalog cannot be read
 * (the page then says what it says without a catalog). Route `data.formerIdPath: 'dataset'` also resolves the last
 * path segment (`/datasets/<id>`).
 */
export const formerIdsGuard: CanActivateFn = (route, state) => {
  const pathId = route.data['formerIdPath'] === 'dataset' ? route.paramMap.get('id') : null;
  if (!pathId && !namesIds(route.queryParams)) {
    return true;
  }
  const router = inject(Router);
  const catalog$ = inject(LocatrixDataSource).catalog();
  return catalog$.pipe(
    take(1),
    map((catalog): true | RedirectCommand => {
      const ids = formerIds(catalog);
      const query = rewriteQuery(route.queryParams, ids);
      const path = pathId ? currentDatasetId(ids, pathId) : null;
      if (!query && path === pathId) {
        return true;
      }
      const tree = router.parseUrl(state.url);
      tree.queryParams = { ...tree.queryParams, ...query };
      const segments = tree.root.children['primary']?.segments;
      if (path && segments && segments.length > 0) {
        const last = segments[segments.length - 1];
        segments[segments.length - 1] = new UrlSegment(path, last.parameters);
      }
      return new RedirectCommand(tree, { replaceUrl: true });
    }),
    catchError((): Observable<true> => of(true)),
  );
};

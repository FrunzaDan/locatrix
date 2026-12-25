import { computed, inject, Signal } from '@angular/core';
import { Router, UrlTree } from '@angular/router';

/**
 * Whether the router is on its way to another page than the one shown (a change of query alone is not). A page that
 * writes its state to the address on its own, once its data has loaded, writes nothing meanwhile: the router would drop
 * the visitor's navigation for that write, and after Back the write would replace the history entry they went back to.
 * An effect that reads it runs again when the navigation ends without leaving. Call it in an injection context.
 */
export function leavingPage(): Signal<boolean> {
  const router = inject(Router);
  return computed(() => {
    const target = router.currentNavigation()?.extractedUrl;
    return target !== undefined && urlPath(target) !== urlPath(router.parseUrl(router.url));
  });
}

/** The primary path of a URL ("explore", "places/XX1"), without its query. */
function urlPath(url: UrlTree): string {
  return (url.root.children['primary']?.segments ?? []).map((s) => s.path).join('/');
}

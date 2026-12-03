/** The parts of the page's address that a language switch keeps. */
export interface PageAddress {
  readonly pathname: string;
  readonly search: string;
  readonly hash: string;
}

/**
 * The address of the same page and query in another language (ADR-0026): `<app root>/<target>/<route>?…#…`.
 * Each language's build is served from its own folder, which is the page's base href (`/en/`, `/locatrix/ro/`);
 * the app root is that base without the language folder, so the app may sit under any path. A base that does not
 * end in the current language's folder is taken as the root itself.
 */
export function languageUrl(
  target: string,
  current: string,
  basePath: string,
  page: PageAddress,
): string {
  const base = basePath.endsWith('/') ? basePath : `${basePath}/`;
  const folder = `${current}/`;
  const root = base.endsWith(`/${folder}`) ? base.slice(0, -folder.length) : base;
  const path = page.pathname.endsWith('/') ? page.pathname : `${page.pathname}/`;
  const route =
    path === base
      ? ''
      : page.pathname.startsWith(base)
        ? page.pathname.slice(base.length)
        : page.pathname.replace(/^\/+/, '');
  return `${root}${target}/${route}${page.search}${page.hash}`;
}

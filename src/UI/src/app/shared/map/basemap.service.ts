import { effect, inject, Injectable, LOCALE_ID, Signal, signal } from '@angular/core';
import type { StyleSpecification } from 'maplibre-gl';
import { PMTiles } from 'pmtiles';
import {
  BasemapOption,
  BasemapSource,
  SelfHostedBasemap,
} from '../../core/config/app-config.constants';
import {
  BasemapStyle,
  describeSource,
  resolveBasemap,
  ResolvedBasemap,
  selfHostedStyle,
  selfHostedUrls,
  themedSource,
} from './basemap-style';
import { ColorTheme } from '../../core/theme/palette';
import { COLOR_THEME } from '../../core/theme/theme.service';

/**
 * Picks the basemap to draw (ADR-0019): for each configured option, the first source that answers. A self-hosted
 * source counts when its archive answers a Range request with a PMTiles vector header and its sprite and fonts are
 * there; a style URL when the style loads. Each source is checked once per session, so a missing archive costs one
 * failed request, not one per tile. Labels follow the build's language (`LOCALE_ID`: `en`, `ro`; ADR-0019, ADR-0026)
 * unless the source pins a `labelLanguage`. In dark mode (D12) a self-hosted basemap draws its flavor's dark
 * counterpart (`themedSource`); the public fallback style stays light.
 */
@Injectable({ providedIn: 'root' })
export class BasemapService {
  /** Language of the map labels: the language part of the locale ('en-US' in unit tests → 'en'). */
  private readonly labelLanguage = inject(LOCALE_ID).split('-')[0].toLowerCase();
  private readonly checks = new Map<BasemapSource, Promise<Exclude<BasemapStyle, null>>>();
  private readonly resolved = new Map<BasemapOption, Promise<ResolvedBasemap>>();
  /** One check per URL: both flavors read the same archive, fonts and sprite folder. */
  private readonly fetched = new Map<string, Promise<unknown>>();
  private readonly theme = inject(COLOR_THEME);
  /** Each option's dark version, made once so its sources keep one check each. */
  private readonly darkOptions = new WeakMap<BasemapOption, BasemapOption>();

  resolve(option: BasemapOption | undefined): Promise<ResolvedBasemap> {
    if (!option) {
      return Promise.resolve({ style: null, sourceIndex: -1, skipped: [] });
    }
    let result = this.resolved.get(option);
    if (!result) {
      result = resolveBasemap(option.sources, (source) => this.check(source)).then((r) => {
        if (r.skipped.length > 0) {
          console.warn(`Basemap "${option.label}": skipped ${r.skipped.join('; ')}`);
        }
        return r;
      });
      this.resolved.set(option, result);
    }
    return result;
  }

  /**
   * The style of the option in `selected`, as a signal for `lx-choropleth-map`'s `basemapStyle`: `undefined` until the
   * first answer, then the latest resolved style (kept while another option is checked). Call in an injection context.
   */
  styleOf(selected: () => BasemapOption | undefined): Signal<BasemapStyle | undefined> {
    const style = signal<BasemapStyle | undefined>(undefined);
    const current = () => this.forTheme(selected(), this.theme());
    effect(() => {
      const option = current();
      void this.resolve(option).then((r) => {
        if (current() === option) {
          style.set(r.style);
        }
      });
    });
    return style.asReadonly();
  }

  /** The option as drawn in `theme`: its self-hosted sources in their dark flavor in dark mode. */
  private forTheme(
    option: BasemapOption | undefined,
    theme: ColorTheme,
  ): BasemapOption | undefined {
    if (!option || theme === 'light') {
      return option;
    }
    let dark = this.darkOptions.get(option);
    if (!dark) {
      dark = { ...option, sources: option.sources.map((s) => themedSource(s, theme)) };
      this.darkOptions.set(option, dark);
    }
    return dark;
  }

  private check(source: BasemapSource): Promise<Exclude<BasemapStyle, null>> {
    let check = this.checks.get(source);
    if (!check) {
      check =
        source.kind === 'pmtiles' ? this.checkSelfHosted(source) : this.checkStyleUrl(source.url);
      this.checks.set(source, check);
    }
    return check;
  }

  private async checkSelfHosted(source: SelfHostedBasemap): Promise<StyleSpecification> {
    const urls = selfHostedUrls(source, document.baseURI);
    // The archive first: when it is missing (the usual case without a basemap), that is the only failed request.
    const tileType = await this.once(`pmtiles:${urls.archive}`, async () => {
      const header = await new PMTiles(urls.archive).getHeader();
      return header.tileType;
    });
    if (tileType !== 1) {
      throw new Error(`${describeSource(source)} is not a vector-tile archive`);
    }
    await Promise.all([
      this.once(`${urls.sprite}.json`, () => expectOk(`${urls.sprite}.json`)),
      this.once(urls.glyphSample, () => expectOk(urls.glyphSample)),
    ]);
    return selfHostedStyle(source, urls, this.labelLanguage);
  }

  private async checkStyleUrl(url: string): Promise<string> {
    const style = await this.once(
      url,
      async () => (await expectOk(url)).json() as Promise<unknown>,
    );
    if (
      typeof style !== 'object' ||
      style === null ||
      (style as { version?: unknown }).version !== 8
    ) {
      throw new Error('not a MapLibre style');
    }
    return url;
  }

  private once<T>(key: string, load: () => Promise<T>): Promise<T> {
    let result = this.fetched.get(key) as Promise<T> | undefined;
    if (!result) {
      result = load();
      this.fetched.set(key, result);
    }
    return result;
  }
}

async function expectOk(url: string): Promise<Response> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} for ${url}`);
  }
  return response;
}

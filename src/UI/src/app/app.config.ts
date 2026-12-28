import { provideHttpClient, withFetch } from '@angular/common/http';
import { DOCUMENT } from '@angular/common';
import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import {
  provideRouter,
  TitleStrategy,
  UrlSerializer,
  withComponentInputBinding,
  withInMemoryScrolling,
  withViewTransitions,
} from '@angular/router';
import { environment } from '../environments/environment';
import { routes } from './app.routes';
import { APP_CONFIG } from './core/config/app-config.constants';
import { SingleValueUrlSerializer } from './core/config/single-value-url-serializer';
import { LocatrixDataSource } from './core/data/data-source.service';
import { StaticDataSource } from './core/data/static-data-source.service';
import { ContentStore } from './core/stores/content-store.service';
import { KEY_EVENTS } from './core/stores/key-events';
import { ThemeService } from './core/theme/theme.service';
import { paletteStyleTokens } from './core/theme/palette';
import { PageTitleStrategy } from './shell/page-title-strategy';
import { ViewTransitionService } from './shared/ui/view-transition/view-transition.service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // The palette as CSS custom properties (`--lx-rating-0…20`, `--lx-better`, `--lx-worse`, `--lx-no-data`), each a
    // `light-dark()` pair that follows the page's colour scheme; and the theme (D12) applied to <html> from the start.
    provideAppInitializer(() => {
      const root = inject(DOCUMENT).documentElement;
      for (const [name, value] of Object.entries(paletteStyleTokens())) {
        root.style.setProperty(name, value);
      }
      inject(ThemeService);
    }),
    provideRouter(
      routes,
      withComponentInputBinding(),
      // Only for the router's `Scroll` events: `shell/page-scroll.service.ts` scrolls when the page changes, not
      // when its query does.
      withInMemoryScrolling({ scrollPositionRestoration: 'disabled' }),
      // A page change fades the content into place and morphs named elements (a pressed card into the next page's
      // title, styles.scss); one place to another animates too. A change of query only (a tab, a map move, a filter)
      // keeps the page as it is; reduced motion and slow pages skip it (shared/ui/view-transition/).
      withViewTransitions({
        skipInitialTransition: true,
        onViewTransitionCreated: ({ transition, from, to }) =>
          inject(ViewTransitionService).begin(transition, from, to),
      }),
    ),
    // A page that named itself in the tab (a place, a dataset) keeps the name when only its query changes.
    { provide: TitleStrategy, useExisting: PageTitleStrategy },
    // A repeated query parameter is read as its first value: every page expects a text.
    { provide: UrlSerializer, useClass: SingleValueUrlSerializer },
    provideHttpClient(withFetch()),
    { provide: APP_CONFIG, useValue: environment },
    // Milestone 1 reads static artifacts; swap for an API-backed implementation in Milestone 2.
    { provide: LocatrixDataSource, useClass: StaticDataSource },
    // The country's key events (ADR-0093), marked on every time chart: the published content's.
    { provide: KEY_EVENTS, useFactory: () => inject(ContentStore).events },
    // The form-field defaults and ECharts are provided by the components that use them (core/config/
    // form-field-defaults.ts, echarts-provider.ts), so their libraries stay out of the initial bundle.
  ],
};

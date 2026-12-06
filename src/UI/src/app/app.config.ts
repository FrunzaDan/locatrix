import { provideHttpClient, withFetch } from '@angular/common/http';
import { DOCUMENT } from '@angular/common';
import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { MAT_FORM_FIELD_DEFAULT_OPTIONS } from '@angular/material/form-field';
import {
  ActivatedRouteSnapshot,
  provideRouter,
  withComponentInputBinding,
  withInMemoryScrolling,
  withViewTransitions,
} from '@angular/router';
import { provideEchartsCore } from 'ngx-echarts';
import { environment } from '../environments/environment';
import { routes } from './app.routes';
import { APP_CONFIG } from './core/config/app-config.constants';
import { LocatrixDataSource } from './core/data/data-source.service';
import { StaticDataSource } from './core/data/static-data-source.service';
import { ThemeService } from './core/theme/theme.service';
import { paletteStyleTokens } from './core/theme/palette';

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
      withInMemoryScrolling({ scrollPositionRestoration: 'top' }),
      // A page change fades the content into place (styles.scss); a change of query only (a map move, a filter)
      // keeps the page as it is.
      withViewTransitions({
        skipInitialTransition: true,
        onViewTransitionCreated: ({ transition, from, to }) => {
          if (leafRoute(from) === leafRoute(to)) {
            transition.skipTransition();
          }
        },
      }),
    ),
    provideHttpClient(withFetch()),
    { provide: APP_CONFIG, useValue: environment },
    // Milestone 1 reads static artifacts; swap for an API-backed implementation in Milestone 2.
    { provide: LocatrixDataSource, useClass: StaticDataSource },
    // Outlined, compact form fields without reserved hint space (filters sit in dense toolbars).
    {
      provide: MAT_FORM_FIELD_DEFAULT_OPTIONS,
      useValue: { appearance: 'outline', subscriptSizing: 'dynamic' },
    },
    // ECharts is loaded lazily, only when a chart is first rendered.
    provideEchartsCore({
      echarts: () => import('./shared/charts/echarts-setup').then((m) => m.echarts),
    }),
  ],
};

/** The route config a snapshot ends in: the same one before and after means only the query or a parameter changed. */
function leafRoute(snapshot: ActivatedRouteSnapshot): unknown {
  let node = snapshot;
  while (node.firstChild) {
    node = node.firstChild;
  }
  return node.routeConfig;
}

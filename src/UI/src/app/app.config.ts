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
import { APP_CONFIG } from './constants/app-config.constants';
import { LocatrixDataSource } from './services/data-source.service';
import { StaticDataSource } from './services/static-data-source.service';
import { paletteTokens } from './utils/palette';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // The palette as CSS custom properties (`--lx-rating-0…20`, `--lx-better`, `--lx-worse`, `--lx-no-data`).
    provideAppInitializer(() => {
      const root = inject(DOCUMENT).documentElement;
      for (const [name, value] of Object.entries(paletteTokens())) {
        root.style.setProperty(name, value);
      }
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
      echarts: () => import('./components/charts/echarts-setup').then((m) => m.echarts),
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

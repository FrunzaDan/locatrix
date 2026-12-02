import { provideHttpClient, withFetch } from '@angular/common/http';
import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { MAT_FORM_FIELD_DEFAULT_OPTIONS } from '@angular/material/form-field';
import { provideRouter, withComponentInputBinding, withInMemoryScrolling } from '@angular/router';
import { provideEchartsCore } from 'ngx-echarts';
import { environment } from '../environments/environment';
import { routes } from './app.routes';
import { APP_CONFIG } from './constants/app-config.constants';
import { LocatrixDataSource } from './services/data-source.service';
import { StaticDataSource } from './services/static-data-source.service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(
      routes,
      withComponentInputBinding(),
      withInMemoryScrolling({ scrollPositionRestoration: 'top' }),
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

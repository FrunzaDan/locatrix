import { Routes } from '@angular/router';
import { withIcons } from './core/config/icon-loader';
import { formerIdsGuard } from './core/ids/former-ids.guard';

/**
 * Every page is lazy-loaded; pages never import each other. Pages whose links name datasets or overlays open a former
 * id (ADR-0063) at the current one (`formerIdsGuard`, the address rewritten in place).
 */
export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
  {
    path: 'dashboard',
    title: $localize`:Browser tab title of the overview page@@core.title.dashboard:Dashboard · Clar`,
    loadComponent: () =>
      withIcons(
        import('./features/dashboard/dashboard.component').then((m) => m.DashboardComponent),
      ),
  },
  {
    path: 'explore',
    canActivate: [formerIdsGuard],
    title: $localize`:Browser tab title of the Explore page@@core.title.explore:Explore · Clar`,
    loadComponent: () =>
      withIcons(import('./features/explore/explore.component').then((m) => m.ExploreComponent)),
  },
  {
    path: 'gods-eye',
    canActivate: [formerIdsGuard],
    title: $localize`:Browser tab title of the full-screen map page@@core.title.godsEye:God's Eye · Clar`,
    loadComponent: () =>
      withIcons(import('./features/gods-eye/gods-eye.component').then((m) => m.GodsEyeComponent)),
  },
  {
    path: 'datasets',
    title: $localize`:Browser tab title of the dataset catalog@@core.title.datasets:Datasets · Clar`,
    loadComponent: () =>
      withIcons(
        import('./features/datasets/dataset-list/dataset-list.component').then(
          (m) => m.DatasetListComponent,
        ),
      ),
  },
  {
    path: 'datasets/:id',
    canActivate: [formerIdsGuard],
    data: { formerIdPath: 'dataset' },
    title: $localize`:Browser tab title of one dataset's page@@core.title.dataset:Dataset · Clar`,
    loadComponent: () =>
      withIcons(
        import('./features/datasets/dataset-detail/dataset-detail.component').then(
          (m) => m.DatasetDetailComponent,
        ),
      ),
  },
  {
    path: 'categories/:id',
    title: $localize`:Browser tab title of a category's page until its name is known@@categoryPage.title.category:Category · Clar`,
    loadComponent: () =>
      withIcons(
        import('./features/category/category-page.component').then((m) => m.CategoryPageComponent),
      ),
  },
  {
    path: 'places/:id',
    title: $localize`:Browser tab title of a place's page until its name is known@@placePage.title.place:Place · Clar`,
    loadComponent: () =>
      withIcons(import('./features/place/place-page.component').then((m) => m.PlacePageComponent)),
  },
  {
    path: 'find',
    title: $localize`:Browser tab title of the page that finds places by conditions on their values@@placeFinder.title.page:Find places · Clar`,
    loadComponent: () =>
      withIcons(import('./features/find/find-page.component').then((m) => m.FindPageComponent)),
  },
  {
    path: 'compare',
    title: $localize`:Browser tab title of the page that shows up to three places side by side@@comparePage.title.page:Compare places · Clar`,
    loadComponent: () =>
      withIcons(
        import('./features/compare/compare-page.component').then((m) => m.ComparePageComponent),
      ),
  },
  {
    path: 'claims',
    title: $localize`:Browser tab title of the page that sets what people say about a place beside the figures@@placeClaims.title.page:Check a claim · Clar`,
    loadComponent: () =>
      withIcons(
        import('./features/place/claims/claims-page.component').then((m) => m.ClaimsPageComponent),
      ),
  },
  {
    path: 'analytics',
    canActivate: [formerIdsGuard],
    title: $localize`:Browser tab title of the Analytics page@@core.title.analytics:Analytics · Clar`,
    loadComponent: () =>
      withIcons(
        import('./features/analytics/analytics.component').then((m) => m.AnalyticsComponent),
      ),
  },
  {
    path: 'about',
    title: $localize`:Browser tab title of the about and methodology page@@about.title.about:About and methodology · Clar`,
    loadComponent: () =>
      withIcons(import('./features/about/about.component').then((m) => m.AboutComponent)),
  },
  {
    path: 'admin',
    title: $localize`:Browser tab title of the build report page@@core.title.admin:Data operations · Clar`,
    loadComponent: () =>
      withIcons(import('./features/admin/admin.component').then((m) => m.AdminComponent)),
  },
  {
    // A map for other sites to frame (wave 11, agent Q): rendered without the shell (`App`).
    path: 'embed/map',
    canActivate: [formerIdsGuard],
    title: $localize`:Browser tab title of the map made to be framed by other sites@@embed.title.map:Map · Clar`,
    loadComponent: () =>
      withIcons(import('./features/embed/embed-map.component').then((m) => m.EmbedMapComponent)),
  },
  {
    path: 'embed/chart',
    title: $localize`:Browser tab title of the chart made to be framed by other sites@@shareCard.title.embedChart:Chart · Clar`,
    loadComponent: () =>
      withIcons(
        import('./features/embed/embed-chart.component').then((m) => m.EmbedChartComponent),
      ),
  },
  { path: '**', redirectTo: 'dashboard' },
];

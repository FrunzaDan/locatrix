import { Routes } from '@angular/router';

/** Every page is lazy-loaded; pages never import each other. */
export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
  {
    path: 'dashboard',
    title: $localize`:Browser tab title of the overview page@@core.title.dashboard:Dashboard · Locatrix`,
    loadComponent: () =>
      import('./components/dashboard/dashboard.component').then((m) => m.DashboardComponent),
  },
  {
    path: 'explore',
    title: $localize`:Browser tab title of the Explore page@@core.title.explore:Explore · Locatrix`,
    loadComponent: () =>
      import('./components/explore/explore.component').then((m) => m.ExploreComponent),
  },
  {
    path: 'gods-eye',
    title: $localize`:Browser tab title of the full-screen map page@@core.title.godsEye:God's Eye · Locatrix`,
    loadComponent: () =>
      import('./components/gods-eye/gods-eye.component').then((m) => m.GodsEyeComponent),
  },
  {
    path: 'datasets',
    title: $localize`:Browser tab title of the dataset catalog@@core.title.datasets:Datasets · Locatrix`,
    loadComponent: () =>
      import('./components/dataset-list/dataset-list.component').then(
        (m) => m.DatasetListComponent,
      ),
  },
  {
    path: 'datasets/:id',
    title: $localize`:Browser tab title of one dataset's page@@core.title.dataset:Dataset · Locatrix`,
    loadComponent: () =>
      import('./components/dataset-detail/dataset-detail.component').then(
        (m) => m.DatasetDetailComponent,
      ),
  },
  {
    path: 'places/:id',
    title: $localize`:Browser tab title of a place's page until its name is known@@placePage.title.place:Place · Locatrix`,
    loadComponent: () =>
      import('./components/place-page/place-page.component').then((m) => m.PlacePageComponent),
  },
  {
    path: 'analytics',
    title: $localize`:Browser tab title of the Analytics page@@core.title.analytics:Analytics · Locatrix`,
    loadComponent: () =>
      import('./components/analytics/analytics.component').then((m) => m.AnalyticsComponent),
  },
  {
    path: 'about',
    title: $localize`:Browser tab title of the about and methodology page@@about.title.about:About and methodology · Locatrix`,
    loadComponent: () => import('./components/about/about.component').then((m) => m.AboutComponent),
  },
  {
    path: 'admin',
    title: $localize`:Browser tab title of the build report page@@core.title.admin:Data operations · Locatrix`,
    loadComponent: () => import('./components/admin/admin.component').then((m) => m.AdminComponent),
  },
  {
    // A map for other sites to frame (wave 11, agent Q): rendered without the shell (`App`).
    path: 'embed/map',
    title: $localize`:Browser tab title of the map made to be framed by other sites@@embed.title.map:Map · Locatrix`,
    loadComponent: () =>
      import('./components/embed-map/embed-map.component').then((m) => m.EmbedMapComponent),
  },
  { path: '**', redirectTo: 'dashboard' },
];

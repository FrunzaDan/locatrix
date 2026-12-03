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
    path: 'analytics',
    title: $localize`:Browser tab title of the Analytics page@@core.title.analytics:Analytics · Locatrix`,
    loadComponent: () =>
      import('./components/analytics/analytics.component').then((m) => m.AnalyticsComponent),
  },
  {
    path: 'admin',
    title: $localize`:Browser tab title of the build report page@@core.title.admin:Data operations · Locatrix`,
    loadComponent: () => import('./components/admin/admin.component').then((m) => m.AdminComponent),
  },
  { path: '**', redirectTo: 'dashboard' },
];

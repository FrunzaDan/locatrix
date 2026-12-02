import { Routes } from '@angular/router';

/** Every page is lazy-loaded; pages never import each other. */
export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
  {
    path: 'dashboard',
    title: 'Dashboard · Locatrix',
    loadComponent: () =>
      import('./components/dashboard/dashboard.component').then((m) => m.DashboardComponent),
  },
  {
    path: 'explore',
    title: 'Explore · Locatrix',
    loadComponent: () =>
      import('./components/explore/explore.component').then((m) => m.ExploreComponent),
  },
  {
    path: 'gods-eye',
    title: "God's Eye · Locatrix",
    loadComponent: () =>
      import('./components/gods-eye/gods-eye.component').then((m) => m.GodsEyeComponent),
  },
  {
    path: 'datasets',
    title: 'Datasets · Locatrix',
    loadComponent: () =>
      import('./components/dataset-list/dataset-list.component').then(
        (m) => m.DatasetListComponent,
      ),
  },
  {
    path: 'datasets/:id',
    title: 'Dataset · Locatrix',
    loadComponent: () =>
      import('./components/dataset-detail/dataset-detail.component').then(
        (m) => m.DatasetDetailComponent,
      ),
  },
  {
    path: 'analytics',
    title: 'Analytics · Locatrix',
    loadComponent: () =>
      import('./components/analytics/analytics.component').then((m) => m.AnalyticsComponent),
  },
  {
    path: 'admin',
    title: 'Data operations · Locatrix',
    loadComponent: () => import('./components/admin/admin.component').then((m) => m.AdminComponent),
  },
  { path: '**', redirectTo: 'dashboard' },
];

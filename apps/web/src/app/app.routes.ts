import { Routes } from '@angular/router';

/** Every feature is lazy-loaded; features never import each other. */
export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
  {
    path: 'dashboard',
    title: 'Dashboard · Locatrix',
    loadComponent: () => import('./features/dashboard/dashboard-page').then((m) => m.DashboardPage),
  },
  {
    path: 'explore',
    title: 'Explore · Locatrix',
    loadComponent: () => import('./features/explore/explore-page').then((m) => m.ExplorePage),
  },
  {
    path: 'gods-eye',
    title: "God's Eye · Locatrix",
    loadComponent: () => import('./features/gods-eye/gods-eye-page').then((m) => m.GodsEyePage),
  },
  {
    path: 'datasets',
    loadChildren: () =>
      import('./features/datasets/datasets.routes').then((m) => m.DATASETS_ROUTES),
  },
  {
    path: 'analytics',
    title: 'Analytics · Locatrix',
    loadComponent: () => import('./features/analytics/analytics-page').then((m) => m.AnalyticsPage),
  },
  {
    path: 'admin',
    title: 'Data operations · Locatrix',
    loadComponent: () => import('./features/admin/admin-page').then((m) => m.AdminPage),
  },
  { path: '**', redirectTo: 'dashboard' },
];

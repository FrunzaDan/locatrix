import { Routes } from '@angular/router';

export const DATASETS_ROUTES: Routes = [
  {
    path: '',
    title: 'Datasets · Locatrix',
    loadComponent: () => import('./dataset-list-page').then((m) => m.DatasetListPage),
  },
  {
    path: ':id',
    title: 'Dataset · Locatrix',
    loadComponent: () => import('./dataset-detail-page').then((m) => m.DatasetDetailPage),
  },
];

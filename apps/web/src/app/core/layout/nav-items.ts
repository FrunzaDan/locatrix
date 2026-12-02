import { IconName } from '../../shared/ui/icons';

export interface NavItem {
  readonly path: string;
  readonly label: string;
  readonly icon: IconName;
}

export const NAV_ITEMS: readonly NavItem[] = [
  { path: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
  { path: '/explore', label: 'Explore', icon: 'map' },
  { path: '/gods-eye', label: "God's Eye", icon: 'visibility' },
  { path: '/datasets', label: 'Datasets', icon: 'database' },
  { path: '/analytics', label: 'Analytics', icon: 'show_chart' },
];

export const ADMIN_ITEMS: readonly NavItem[] = [
  { path: '/admin', label: 'Data operations', icon: 'settings' },
];

import { isIconName } from '../../core/config/icons.constants';
import {
  CATEGORY_ICONS,
  FALLBACK_CATEGORY_ICON,
  LIVE_LAYER_ICON,
  categoryIcon,
  changeIcon,
} from './data-icons';

describe('data icons', () => {
  it('gives every known category an icon that exists', () => {
    for (const [category, icon] of Object.entries(CATEGORY_ICONS)) {
      expect(isIconName(icon), category).toBe(true);
      expect(categoryIcon(category)).toBe(icon);
    }
    expect(isIconName(FALLBACK_CATEGORY_ICON)).toBe(true);
    expect(isIconName(LIVE_LAYER_ICON)).toBe(true);
  });

  it('falls back for an unknown, missing or inherited id', () => {
    expect(categoryIcon('not-a-category')).toBe(FALLBACK_CATEGORY_ICON);
    expect(categoryIcon(undefined)).toBe(FALLBACK_CATEGORY_ICON);
    expect(categoryIcon(null)).toBe(FALLBACK_CATEGORY_ICON);
    expect(categoryIcon('toString')).toBe(FALLBACK_CATEGORY_ICON);
  });

  it('draws a change as up, down or flat', () => {
    expect(changeIcon(3)).toBe('trending_up');
    expect(changeIcon(-0.5)).toBe('trending_down');
    expect(changeIcon(0)).toBe('trending_flat');
    expect(changeIcon(0.4, 0.5)).toBe('trending_flat');
    expect(changeIcon(Number.NaN)).toBe('trending_flat');
  });
});

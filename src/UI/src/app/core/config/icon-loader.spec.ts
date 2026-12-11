import { iconPath, loadMoreIcons, withIcons } from './icon-loader';
import { ICONS, isIconName, MORE_ICON_NAMES } from './icons.constants';
import { MORE_ICONS } from './icons-more.constants';

describe('icon loader', () => {
  it('gives a first-download icon at once', () => {
    expect(iconPath('check')).toBe(ICONS.check);
  });

  it('gives every lazy icon its path once the chunk has loaded', async () => {
    await loadMoreIcons();
    for (const name of MORE_ICON_NAMES) {
      expect(iconPath(name), name).toBe(MORE_ICONS[name]);
    }
  });

  it('keeps the two tables apart and knows every name', () => {
    for (const name of MORE_ICON_NAMES) {
      expect(Object.hasOwn(ICONS, name), name).toBe(false);
      expect(isIconName(name)).toBe(true);
    }
    expect(isIconName('check')).toBe(true);
    expect(isIconName('not-an-icon')).toBe(false);
    expect(isIconName('toString')).toBe(false);
  });

  it('resolves a page with its icons', async () => {
    await expect(withIcons(Promise.resolve('page'))).resolves.toBe('page');
  });
});

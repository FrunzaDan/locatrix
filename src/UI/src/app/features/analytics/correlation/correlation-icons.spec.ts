import { isIconName } from '../../../core/config/icons.constants';
import { CORRELATION_THEMES } from '../../../core/config/country-content.constants';
import { categoryIcon, FALLBACK_CATEGORY_ICON } from '../../../shared/indicators/data-icons';
import {
  coefficientPercent,
  FoldState,
  foldStep,
  STAT_ICONS,
  THEME_CATEGORIES,
  themeIcon,
  TWO_SOURCES_ICON,
} from './correlation-icons';

describe('correlation icons', () => {
  it('gives every theme an icon that exists, borrowed from its catalog category', () => {
    for (const theme of CORRELATION_THEMES) {
      expect(isIconName(themeIcon(theme)), theme).toBe(true);
    }
    expect(themeIcon('health')).toBe(categoryIcon('health'));
    expect(themeIcon('people')).toBe(categoryIcon('demographics'));
    expect(themeIcon('housing-environment')).toBe(categoryIcon('housing'));
    expect(themeIcon('two-sources')).toBe(TWO_SOURCES_ICON);
    // Each named category is a real one (not the fallback).
    for (const category of Object.values(THEME_CATEGORIES)) {
      if (category !== null) {
        expect(categoryIcon(category), category).not.toBe(FALLBACK_CATEGORY_ICON);
      }
    }
  });

  it('falls back for "other", an unknown or an inherited theme', () => {
    expect(themeIcon('other')).toBe(FALLBACK_CATEGORY_ICON);
    expect(themeIcon('not-a-theme')).toBe(FALLBACK_CATEGORY_ICON);
    expect(themeIcon('toString')).toBe(FALLBACK_CATEGORY_ICON);
  });

  it('gives every statistic an icon that exists', () => {
    for (const [stat, icon] of Object.entries(STAT_ICONS)) {
      expect(isIconName(icon), stat).toBe(true);
    }
  });
});

describe('coefficientPercent', () => {
  it('places −1, 0 and +1 at the left end, the middle and the right end', () => {
    expect(coefficientPercent(-1)).toBe(0);
    expect(coefficientPercent(0)).toBe(50);
    expect(coefficientPercent(1)).toBe(100);
    expect(coefficientPercent(0.5)).toBe(75);
    expect(coefficientPercent(-0.3)).toBeCloseTo(35);
  });

  it('clamps past the ends and has no place for a missing or non-finite value', () => {
    expect(coefficientPercent(1.0000001)).toBe(100);
    expect(coefficientPercent(-2)).toBe(0);
    expect(coefficientPercent(null)).toBeNull();
    expect(coefficientPercent(undefined)).toBeNull();
    expect(coefficientPercent(Number.NaN)).toBeNull();
    expect(coefficientPercent(Number.POSITIVE_INFINITY)).toBeNull();
  });
});

describe('foldStep', () => {
  it('opens from the summary, folds closed on the next press and reopens mid-fold', () => {
    expect(foldStep('closed', 'summary', false)).toBe('open');
    expect(foldStep('open', 'summary', false)).toBe('closing');
    expect(foldStep('closing', 'summary', false)).toBe('open');
    expect(foldStep('closing', 'folded', false)).toBe('closed');
  });

  it('closes at once under reduced motion', () => {
    expect(foldStep('open', 'summary', true)).toBe('closed');
    expect(foldStep('closed', 'summary', true)).toBe('open');
  });

  it('follows the element only when it changes on its own', () => {
    // A script or find-in-page opened the closed <details>.
    expect(foldStep('closed', 'opened', false)).toBe('open');
    // Our own open, and the element still open while it folds: no change.
    expect(foldStep('open', 'opened', false)).toBe('open');
    expect(foldStep('closing', 'opened', false)).toBe('closing');
    // Closed from outside: drawn no more, whatever the state.
    for (const s of ['closed', 'open', 'closing'] as FoldState[]) {
      expect(foldStep(s, 'closed', false)).toBe('closed');
    }
  });

  it('closes an open list once the reader is done with it, and never opens it again', () => {
    expect(foldStep('open', 'done', false)).toBe('closing');
    expect(foldStep('open', 'done', true)).toBe('closed');
    expect(foldStep('closing', 'done', false)).toBe('closing');
    expect(foldStep('closed', 'done', false)).toBe('closed');
  });

  it('ignores a fold end that comes late', () => {
    expect(foldStep('open', 'folded', false)).toBe('open');
    expect(foldStep('closed', 'folded', false)).toBe('closed');
  });
});

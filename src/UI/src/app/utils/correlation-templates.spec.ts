import { CORRELATION_THEMES, CorrelationTemplate } from '../constants/country-content.constants';
import { ROMANIA_CORRELATION_TEMPLATES } from '../../environments/correlation-templates';
import { testDataset } from '../testing/fake-data-source';
import {
  availableTemplates,
  isTemplate3d,
  matchingTemplate,
  templateQueryParams,
  templateState,
} from './correlation-templates';

const POPULATION = testDataset({ geoLevels: ['country', 'nuts3', 'lau'] });
const INCOME = testDataset({
  id: 'xx-income',
  periods: ['2022', '2023'],
  geoLevels: ['nuts3'],
  indicators: [{ ...testDataset().indicators[0], id: 'income', name: 'Income' }],
});

function template(overrides: Partial<CorrelationTemplate> = {}): CorrelationTemplate {
  return {
    id: 'income-and-people',
    title: 'Income and people',
    question: 'Do larger regions earn more?',
    x: { ref: { datasetId: 'xx-population', indicatorId: 'population' }, period: '2024' },
    y: { ref: { datasetId: 'xx-income', indicatorId: 'income' }, period: '2023' },
    level: 'nuts3',
    lookFor: 'The regions far from the line.',
    ...overrides,
  };
}

describe('Correlation templates', () => {
  it('never shows a template pairing justice with civic data, or a categorical axis (ADR-0048)', () => {
    const marked = (sensitivity: 'justice' | 'civic' | 'identity', extra: object = {}) => [
      { ...POPULATION, indicators: [{ ...POPULATION.indicators[0], sensitivity }] },
      { ...INCOME, indicators: [{ ...INCOME.indicators[0], ...extra }] },
    ];
    const levels = ['nuts3'] as const;
    const justiceCivic = marked('justice');
    justiceCivic[1] = {
      ...INCOME,
      indicators: [{ ...INCOME.indicators[0], sensitivity: 'civic' }],
    };
    expect(availableTemplates([template()], justiceCivic, levels)).toEqual([]);
    // Justice with a plain indicator, or identity with civic data, is allowed.
    expect(availableTemplates([template()], marked('justice'), levels)).toHaveLength(1);
    expect(availableTemplates([template()], marked('identity'), levels)).toHaveLength(1);
    const party = marked('civic', { categories: [{ code: 1, label: 'A' }] });
    expect(availableTemplates([template()], party, levels)).toEqual([]);
  });

  it('keeps the templates the catalog can show, in order', () => {
    const a = template({ id: 'a' });
    const b = template({ id: 'b', x: { ...a.x, period: '2023' } });
    expect(availableTemplates([a, b], [POPULATION, INCOME], ['nuts3', 'lau'])).toEqual([a, b]);
  });

  it('leaves out a template with a missing dataset, indicator, period or level', () => {
    const datasets = [POPULATION, INCOME];
    const levels = ['nuts3', 'lau'] as const;
    const missing = [
      template({ x: { ref: { datasetId: 'xx-gone', indicatorId: 'population' }, period: '2024' } }),
      template({ y: { ref: { datasetId: 'xx-income', indicatorId: 'gone' }, period: '2023' } }),
      template({ y: { ref: { datasetId: 'xx-income', indicatorId: 'income' }, period: '2024' } }),
      // Income is published by region only.
      template({ level: 'lau' }),
    ];
    for (const t of missing) {
      expect(availableTemplates([t], datasets, levels)).toEqual([]);
    }
    // A level without boundaries in the catalog cannot be correlated.
    expect(availableTemplates([template()], datasets, ['lau'])).toEqual([]);
  });

  it('turns a template into the correlation state and the link parameters', () => {
    expect(templateState(template())).toEqual({
      x: 'xx-population/population',
      xPeriod: '2024',
      y: 'xx-income/income',
      yPeriod: '2023',
      level: 'nuts3',
      z: null,
      zPeriod: null,
    });
    expect(templateQueryParams(template())).toEqual({
      tab: 'correlation',
      x: 'xx-population/population',
      xperiod: '2024',
      y: 'xx-income/income',
      yperiod: '2023',
      level: 'nuts3',
    });
  });

  it('matches the view only while every part of it is the template’s', () => {
    const t = template();
    const state = templateState(t);
    expect(matchingTemplate([t], state)).toBe(t);
    expect(matchingTemplate([t], { ...state, xPeriod: '2023' })).toBeNull();
    expect(matchingTemplate([t], { ...state, y: 'xx-population/population' })).toBeNull();
    expect(matchingTemplate([t], { ...state, level: 'lau' })).toBeNull();
    expect(matchingTemplate([], state)).toBeNull();
  });

  it('opens a template with a third indicator on the 3D tab, and matches its Z too', () => {
    const t = template({
      z: { ref: { datasetId: 'xx-population', indicatorId: 'population' }, period: '2023' },
    });
    expect(isTemplate3d(t)).toBe(true);
    expect(isTemplate3d(template())).toBe(false);
    expect(templateQueryParams(t)).toEqual({
      tab: 'correlation3d',
      x: 'xx-population/population',
      xperiod: '2024',
      y: 'xx-income/income',
      yperiod: '2023',
      level: 'nuts3',
      z: 'xx-population/population',
      zperiod: '2023',
    });
    const state = templateState(t);
    expect(matchingTemplate([t], state)).toBe(t);
    expect(matchingTemplate([t], { ...state, zPeriod: '2024' })).toBeNull();
    // A 2D template ignores the Z the 2D tab passes through.
    expect(
      matchingTemplate([template()], { ...templateState(template()), z: 'xx-income/income' }),
    ).not.toBeNull();
    // Its Z must be published too.
    const missing = template({
      z: { ref: { datasetId: 'xx-gone', indicatorId: 'z' }, period: '2023' },
    });
    expect(availableTemplates([missing], [POPULATION, INCOME], ['nuts3'])).toEqual([]);
    expect(availableTemplates([t], [POPULATION, INCOME], ['nuts3'])).toEqual([t]);
  });

  it('opens a template with a % change of Y with yfrom, and matches it only with that start', () => {
    const t = template({
      y: { ref: { datasetId: 'xx-income', indicatorId: 'income' }, period: '2023' },
      yFrom: '2022',
    });
    expect(templateQueryParams(t)).toMatchObject({ yperiod: '2023', yfrom: '2022' });
    expect(templateQueryParams(template())).not.toHaveProperty('yfrom');
    const state = templateState(t);
    expect(matchingTemplate([t], state, '2022')).toBe(t);
    expect(matchingTemplate([t], state, null)).toBeNull();
    expect(matchingTemplate([t], state, '2021')).toBeNull();
    // A template without a start does not match a view that shows a % change.
    expect(matchingTemplate([template()], templateState(template()), '2022')).toBeNull();
    expect(availableTemplates([t], [POPULATION, INCOME], ['nuts3'])).toEqual([t]);
    // The start must be one of Y's periods.
    const bad = template({ yFrom: '1999' });
    expect(availableTemplates([bad], [POPULATION, INCOME], ['nuts3'])).toEqual([]);
  });

  it('keeps the two-source option out of the link parameters (the template decides it)', () => {
    const t = template({ line: 'identity' });
    expect(templateQueryParams(t)).toEqual(templateQueryParams(template()));
    expect(matchingTemplate([t], templateState(t))).toBe(t);
  });
});

describe('Romania’s correlation examples', () => {
  const all = ROMANIA_CORRELATION_TEMPLATES;

  it('have unique kebab-case ids', () => {
    const ids = all.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    }
  });

  it('each have a theme, and every theme has examples', () => {
    for (const t of all) {
      expect(CORRELATION_THEMES, t.id).toContain(t.theme);
    }
    for (const theme of CORRELATION_THEMES) {
      expect(all.filter((t) => t.theme === theme).length, theme).toBeGreaterThanOrEqual(2);
    }
  });

  it('draw the 45° line exactly for the two-source theme, in 2D and without a % change', () => {
    for (const t of all) {
      expect(t.line === 'identity', t.id).toBe(t.theme === 'two-sources');
      if (t.line === 'identity') {
        expect(t.z, t.id).toBeUndefined();
        expect(t.yFrom, t.id).toBeUndefined();
      }
    }
  });

  it('never open the same view twice on one tab (the notes would belong to the first)', () => {
    const key = (t: CorrelationTemplate) =>
      JSON.stringify([templateQueryParams(t), t.yFrom ?? null]);
    const keys = all.map(key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('hard questions: enough of them, in 2D and 3D, each saying it is about places, not people', () => {
    const hard = all.filter((t) => t.theme === 'hard-questions');
    expect(hard.length).toBeGreaterThanOrEqual(8);
    expect(hard.some((t) => isTemplate3d(t))).toBe(true);
    expect(hard.some((t) => !isTemplate3d(t))).toBe(true);
    for (const t of hard) {
      // Ecological fallacy (ADR-0048 amendment 2026-12-06): a pattern across places says nothing about a person.
      expect(
        (t.caveats ?? []).some((c) => /places, not people/i.test(c)),
        t.id,
      ).toBe(true);
    }
  });

  it('ask and point: no text states a coefficient, and each has something to look for', () => {
    for (const t of all) {
      const texts = [t.title, t.question, t.lookFor, ...(t.caveats ?? [])];
      for (const text of texts) {
        expect(text.trim().length, t.id).toBeGreaterThan(0);
        expect(text, t.id).not.toMatch(/(\br|ρ|R²)\s*[=≈<>]|\d\s*%/);
      }
    }
  });
});

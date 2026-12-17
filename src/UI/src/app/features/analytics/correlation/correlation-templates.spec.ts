import { CorrelationTemplate } from '../../../core/config/country-content.constants';
import { testDataset } from '../../../testing/fake-data-source';
import {
  availableTemplates,
  isTemplate3d,
  matchingTemplate,
  templateComputed,
  templateQueryParams,
  templateState,
} from './correlation-templates';
import { parseCorrelation } from '../analytics-url-state';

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
    expect(matchingTemplate([t], state, { yFrom: '2022' })).toBe(t);
    expect(matchingTemplate([t], state, { yFrom: null })).toBeNull();
    expect(matchingTemplate([t], state, { yFrom: '2021' })).toBeNull();
    // A template without a start does not match a view that shows a % change.
    expect(matchingTemplate([template()], templateState(template()), { yFrom: '2022' })).toBeNull();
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

  /** ADR-0092: an example's computed axis and an X % change go into its link, and the link finds the example again. */
  describe('computed axes and a % change of X', () => {
    const combined = template({
      x: {
        ref: { datasetId: 'xx-population', indicatorId: 'population' },
        period: '2024',
        combine: {
          op: 'over',
          with: { datasetId: 'xx-income', indicatorId: 'income' },
          period: '2023',
        },
      },
    });
    const changed = template({ xFrom: '2023' });

    /** The example the panel recognises from a link, as it reads the link's parameters. */
    function roundTrip(
      t: CorrelationTemplate,
      edit: (p: Record<string, string>) => void = () => undefined,
    ) {
      const params = templateQueryParams(t);
      edit(params);
      const view = parseCorrelation(params);
      const combine = (op: string | null, w: string | null, period: string | null) =>
        op && w ? { op, with: w, period } : null;
      return matchingTemplate([t], view, {
        xFrom: view.xFrom,
        yFrom: view.yFrom,
        x: combine(view.xOp, view.xWith, view.xWithPeriod),
        y: combine(view.yOp, view.yWith, view.yWithPeriod),
        z: combine(view.zOp, view.zWith, view.zWithPeriod),
      });
    }

    it("writes the operation, B and B's period into the link and recognises it", () => {
      expect(templateQueryParams(combined)).toMatchObject({
        xop: 'over',
        xwith: 'xx-income/income',
        xwithperiod: '2023',
      });
      expect(roundTrip(combined)).toBe(combined);
      // The panel leaves B's period out while it is the default: the link still names the example.
      expect(roundTrip(combined, (p) => delete p['xwithperiod'])).toBe(combined);
      expect(roundTrip(combined, (p) => (p['xop'] = 'share'))).toBeNull();
      expect(roundTrip(combined, (p) => (p['xwithperiod'] = '2022'))).toBeNull();
      // The same axes without the computed value are another view.
      expect(matchingTemplate([combined], templateState(combined))).toBeNull();
    });

    it("writes X's % change start into the link and recognises it", () => {
      expect(templateQueryParams(changed)).toMatchObject({ xfrom: '2023' });
      expect(roundTrip(changed)).toBe(changed);
      expect(matchingTemplate([changed], templateState(changed))).toBeNull();
      expect(templateComputed(template()).xFrom).toBeNull();
    });

    it('needs B published at the level and period, one unit for a difference, and no forbidden pair', () => {
      expect(availableTemplates([combined], [POPULATION, INCOME], ['nuts3'])).toEqual([combined]);
      const lateB = template({
        x: { ...combined.x, combine: { ...combined.x.combine!, period: '1999' } },
      });
      expect(availableTemplates([lateB], [POPULATION, INCOME], ['nuts3'])).toEqual([]);
      const lei = { ...INCOME, indicators: [{ ...INCOME.indicators[0], unit: 'lei' }] };
      const minus = template({
        x: { ...combined.x, combine: { ...combined.x.combine!, op: 'minus' } },
      });
      expect(availableTemplates([minus], [POPULATION, INCOME], ['nuts3'])).toEqual([minus]);
      expect(availableTemplates([minus], [POPULATION, lei], ['nuts3'])).toEqual([]);
      const offences = {
        ...INCOME,
        id: 'xx-offences',
        indicators: [{ ...INCOME.indicators[0], id: 'offences', sensitivity: 'justice' as const }],
      };
      const identity = {
        ...POPULATION,
        indicators: [{ ...POPULATION.indicators[0], sensitivity: 'identity' as const }],
      };
      const byOffences = template({
        x: {
          ...combined.x,
          combine: {
            op: 'over',
            with: { datasetId: 'xx-offences', indicatorId: 'offences' },
            period: '2023',
          },
        },
      });
      // B (justice) is checked against X's own indicator (identity), Y being plain income.
      expect(
        availableTemplates([byOffences], [POPULATION, INCOME, offences], ['nuts3']),
      ).toHaveLength(1);
      expect(availableTemplates([byOffences], [identity, INCOME, offences], ['nuts3'])).toEqual([]);
      expect(
        availableTemplates([template({ xFrom: '1999' })], [POPULATION, INCOME], ['nuts3']),
      ).toEqual([]);
    });
  });
});

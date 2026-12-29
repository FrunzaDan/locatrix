import { testOverlay } from '../../testing/fake-data-source';
import { OverlayInfo } from '../../interfaces/catalog';
import {
  cardProperties,
  formatOverlayDate,
  NOT_AVAILABLE,
  OTHER_COLOR,
  overlayColors,
  overlayValueText,
  pointRadius,
  POINT_RADIUS,
} from './overlay-format';
import { CATEGORICAL, NATURE_GREENS, RATING, SEQUENTIAL } from '../../core/theme/palette';

describe('overlay formatting', () => {
  const overlay = testOverlay();
  const property = (id: string) => overlay.properties.find((p) => p.id === id)!;

  it('formats numbers with unit and decimals, categories by label, and missing values', () => {
    expect(overlayValueText(overlay, property('meanTemp'), 9.84)).toBe('9.8 °C');
    expect(overlayValueText(overlay, property('kind'), 'climate')).toBe('Climate');
    expect(overlayValueText(overlay, property('kind'), 'other')).toBe('other');
    expect(overlayValueText(overlay, property('meanTemp'), null)).toBe(NOT_AVAILABLE);
    expect(overlayValueText(overlay, property('kind'), '')).toBe(NOT_AVAILABLE);
  });

  it("puts the layers' short codes in words, and leaves any other text as published", () => {
    const text = { id: 'confidence', name: 'Confidence', kind: 'text' } as const;
    expect(overlayValueText(overlay, text, 'nominal')).toBe('medium');
    expect(overlayValueText(overlay, text, 'Ephemeral')).toBe('dries out at times');
    expect(overlayValueText(overlay, text, 'Polder')).toBe('Polder');
  });

  it('leaves out a group only when none of its properties has a value', () => {
    const stations: OverlayInfo = testOverlay({
      properties: [
        { id: 'name', name: 'Name', kind: 'text' },
        { id: 'pm10Mean', name: 'PM10 annual mean', kind: 'number', group: 'PM10' },
        { id: 'pm10Capture', name: 'PM10 data capture', kind: 'number', group: 'PM10' },
        { id: 'coMax', name: 'CO highest 8-hour mean', kind: 'number', group: 'CO' },
        { id: 'coCapture', name: 'CO data capture', kind: 'number', group: 'CO' },
      ],
    });
    const ids = (values: Record<string, number | string | null>) =>
      cardProperties(stations, values).map((p) => p.id);

    // PM10 below the 90 % rule keeps its empty mean next to its capture; CO, never measured, goes.
    expect(
      ids({ name: '', pm10Mean: null, pm10Capture: 84.4, coMax: null, coCapture: null }),
    ).toEqual(['name', 'pm10Mean', 'pm10Capture']);
    // A capture of 0 is a value: the instrument reported, nothing valid.
    expect(ids({ coCapture: 0 })).toEqual(['name', 'coMax', 'coCapture']);
  });

  it('writes dates in UTC so a calendar date never shifts', () => {
    expect(formatOverlayDate('2008-01-01')).toBe('1 Jan 2008');
    expect(formatOverlayDate('1977-03-04T19:21:54Z')).toBe('4 Mar 1977, 19:21 UTC');
    expect(formatOverlayDate('soon')).toBe('soon');
  });

  it('colours categories in palette order and plain overlays from the end of the palette', () => {
    const plain1 = testOverlay({ id: 'p1', style: {} });
    const plain2 = testOverlay({ id: 'p2', style: { sizeBy: 'meanTemp', sizeDomain: [0, 10] } });
    const all = [overlay, plain1, plain2];

    expect(overlayColors(overlay, all).categories.map((c) => c.color)).toEqual([
      CATEGORICAL[0],
      CATEGORICAL[1],
    ]);
    expect(overlayColors(plain1, all).single).toBe(CATEGORICAL[CATEGORICAL.length - 1]);
    expect(overlayColors(plain2, all).single).toBe(CATEGORICAL[CATEGORICAL.length - 2]);
    expect(OTHER_COLOR).toBeTruthy();
  });

  it('gives a kind the source does not state a neutral grey, and leaves the others their colours', () => {
    const schools = testOverlay({
      id: 'schools',
      style: {
        colorBy: 'level',
        categories: [
          { value: 'primary', label: 'Primary' },
          { value: 'not-stated', label: 'Level not stated' },
          { value: 'high', label: 'High school' },
        ],
      },
    });
    expect(overlayColors(schools, [schools]).categories.map((c) => c.color)).toEqual([
      CATEGORICAL[0],
      OTHER_COLOR,
      CATEGORICAL[2],
    ]);
  });

  it('draws a nature layer (hue green) in greens, by category or as one colour', () => {
    const parks = testOverlay({
      id: 'parks',
      style: {
        colorBy: 'kind',
        hue: 'green',
        categories: [
          { value: 'a', label: 'A' },
          { value: 'b', label: 'B' },
        ],
      },
    });
    const forest = testOverlay({ id: 'forest', style: { hue: 'green' } });

    expect(overlayColors(parks, [parks]).categories.map((c) => c.color)).toEqual([
      NATURE_GREENS[0],
      NATURE_GREENS[1],
    ]);
    expect(overlayColors(forest, [forest]).single).toBe(NATURE_GREENS[1]);
  });

  it('draws ranked categories on the worse ramp, darker when more severe, with a warning icon', () => {
    const floods = testOverlay({
      id: 'floods',
      style: {
        colorBy: 'kind',
        categories: [
          { value: 'low', label: 'Low water depth', severity: 1 },
          { value: 'high', label: 'High water depth', severity: 3 },
        ],
      },
    });

    const legend = overlayColors(floods, [floods]).categories;

    expect(legend.map((c) => c.color)).toEqual([RATING[7], RATING[0]]);
    expect(legend.every((c) => c.icon === 'warning')).toBe(true);
    expect(overlayColors(overlay, [overlay]).categories.every((c) => c.icon === undefined)).toBe(
      true,
    );
  });

  it('draws rated categories from dark green (best) to dark red (worst), yellow in the middle', () => {
    const rivers = testOverlay({
      id: 'rivers',
      style: {
        colorBy: 'kind',
        categories: [
          { value: 'high', label: 'High status', rating: 2 },
          { value: 'moderate', label: 'Moderate status', rating: 0 },
          { value: 'bad', label: 'Bad status', rating: -2 },
        ],
      },
    });

    expect(overlayColors(rivers, [rivers]).categories.map((c) => c.color)).toEqual([
      RATING[20],
      RATING[10],
      RATING[0],
    ]);
  });

  it('draws ordered classes light to dark on one neutral hue, without a warning icon', () => {
    const grid = testOverlay({
      id: 'grid',
      style: {
        colorBy: 'kind',
        ordered: true,
        categories: [
          { value: 'sparse', label: 'Sparse' },
          { value: 'middle', label: 'Middle' },
          { value: 'dense', label: 'Dense' },
        ],
      },
    });

    const legend = overlayColors(grid, [grid]).categories;

    expect(legend.map((c) => c.color)).toEqual([SEQUENTIAL[0], SEQUENTIAL[3], SEQUENTIAL[6]]);
    expect(legend.every((c) => c.icon === undefined)).toBe(true);
  });

  it('sizes points linearly over the domain and clamps outside it', () => {
    expect(pointRadius(2.5, [2.5, 8])).toBe(POINT_RADIUS[0]);
    expect(pointRadius(8, [2.5, 8])).toBe(POINT_RADIUS[1]);
    expect(pointRadius(20, [2.5, 8])).toBe(POINT_RADIUS[1]);
    expect(pointRadius(5.25, [2.5, 8])).toBeCloseTo((POINT_RADIUS[0] + POINT_RADIUS[1]) / 2);
  });
});

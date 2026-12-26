import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PlaceText, valueTooltipLines } from './place-text';
import {
  ColorScale,
  quantileScale,
  referenceScale,
  sensitiveScale,
} from '../../colour/color-scale';
import { IndicatorDirection } from '../../../interfaces/catalog';
import type { MapBoundaries } from './map-types';
import type { MapCircles } from '../people-circles/people-circles';

describe('map tooltip text', () => {
  const format = (v: number) => `${v.toLocaleString('en-GB')} people`;

  it('says the source flag of a value in words', () => {
    expect(valueTooltipLines(100, 'provisional', format, undefined)).toEqual([
      '100 people (provisional)',
    ]);
    expect(valueTooltipLines(100, null, format, undefined)).toEqual(['100 people']);
    expect(valueTooltipLines(undefined, 'provisional', format, undefined)).toEqual(['No data']);
  });

  it('keeps the better/worse line under a flagged value', () => {
    const reference = { value: 300, label: 'Testland', direction: 'higher-is-better' as const };
    const [value, verdict] = valueTooltipLines(100, 'estimated', format, reference);
    expect(value).toBe('100 people (estimated)');
    expect(verdict).toContain('Testland');
    expect(verdict).toContain('(300 people)');
  });
});

describe('the hover card of a map place (hover wave, idea 1)', () => {
  const values = new Map([
    ['a', 100],
    ['b', 200],
    ['c', 300],
  ]);
  function textOf(
    scale: ColorScale,
    describePlace: ((id: string) => readonly string[]) | null = null,
    placeName: (id: string) => string = (id) => id.toUpperCase(),
    circles: MapCircles | null = null,
  ) {
    return TestBed.runInInjectionContext(
      () =>
        new PlaceText({
          boundaries: signal<MapBoundaries | undefined>(undefined),
          values: signal(values),
          scale: signal(scale),
          format: signal((v: number) => `${v} people`),
          describePlace: signal(describePlace),
          flagOf: signal(null),
          valueNote: signal(null),
          direction: signal<IndicatorDirection | undefined>('higher-is-better'),
          placeName: signal(placeName),
          hoverHint: signal('Click for its details'),
          circles: signal(circles),
          parentName: (id: string) => (id === 'b' ? 'Sibiu' : undefined),
        }),
    );
  }

  it('sets the value between the lowest and highest, with the reference and the rank', () => {
    const scale = referenceScale([100, 200, 300], {
      value: 150,
      label: 'Testland',
      direction: 'higher-is-better',
    });
    const card = textOf(scale).card('b');
    expect(card.title).toBe('B');
    expect(card.subtitle).toBe('Sibiu');
    expect(card.positions).toEqual([
      { share: 0.5, reference: 0.25, low: '100 people', high: '300 people' },
    ]);
    expect(card.rank).toContain('2');
    expect(card.hint).toBe('Click for its details');
  });

  it('says the people a circle stands for, after the value', () => {
    const text = textOf(quantileScale([100, 200, 300]), null, undefined, {
      unit: 1,
      places: [],
      describe: (id) => (id === 'a' ? 'Residents, 2021: 12' : null),
    });
    expect(text.lines('a')).toEqual(['100 people', 'Residents, 2021: 12']);
    expect(text.lines('b')).toEqual(['200 people']);
  });

  it('says the parent of a repeated name aloud, and writes it once on the card', () => {
    const text = textOf(quantileScale([100, 200, 300]), null, () => 'Albești, Sibiu');
    const card = text.card('b', 'Albești');
    expect([card.title, card.subtitle]).toEqual(['Albești', 'Sibiu']);
    expect(text.card('b').title).toBe('Albești');
    expect(text.summary('b')).toContain('Albești, Sibiu');
    expect(text.spokenName('b', 'Albești')).toBe('Albești, Sibiu');
  });

  it('gives no bar and no rank to sensitive values or bivariate cells', () => {
    const sensitive = sensitiveScale([100, 200, 300]);
    expect(textOf(sensitive).card('b').positions).toEqual([]);
    expect(textOf(sensitive).card('b').rank).toBeNull();
    const cells = textOf(quantileScale([100, 200, 300]), () => ['cell']);
    expect(cells.card('b').positions).toEqual([]);
    expect(cells.card('b').rank).toBeNull();
  });

  it('never ranks an unranked scale, nor orders its places by value', () => {
    const sensitive = sensitiveScale([100, 200, 300]);
    const text = textOf(sensitive);
    expect(text.rankOf('c')).toBeNull();
    expect(text.summary('c')).not.toMatch(/highest|best/);
    expect(text.keyboardOrder()).toEqual(['a', 'b', 'c']); // by name, not by value
  });
});

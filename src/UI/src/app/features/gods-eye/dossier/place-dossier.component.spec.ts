import { getDebugNode } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatTooltip } from '@angular/material/tooltip';
import { provideRouter } from '@angular/router';
import { Licence } from '../../../interfaces/catalog';
import { provideFakeData, testCatalog, testDataset } from '../../../testing/fake-data-source';
import { DossierGroup, DossierPlace, PlaceDossierComponent } from './place-dossier.component';

const odbl: Licence = {
  id: 'ODbL-1.0',
  name: 'Open Database License 1.0',
  url: 'https://opendatacommons.org/licenses/odbl/1-0/',
  commercialUse: 'allowed',
};
const source = testCatalog().sources[0];
const place: DossierPlace = {
  id: 'XX1',
  name: 'North',
  level: 'nuts3',
  levelLabel: 'Region',
  facts: [],
  countryName: 'Testland',
  levelNames: { country: 'Country', nuts3: 'Region' },
};
const row = (dataset: ReturnType<typeof testDataset>) => ({
  indicator: dataset.indicators[0],
  period: '2024',
  value: 100,
  rank: 2,
  of: 2,
  countryValue: 300,
  flag: null,
  countryFlag: null,
});
/** Pharmacies under the ODbL (a ratio computed by the app), and population summed for the country. */
const pharmacies = testDataset({
  id: 'xx-pharmacies',
  title: 'Pharmacies',
  licence: odbl,
  indicators: [
    {
      ...testDataset().indicators[0],
      id: 'pharmacies_per_10000',
      name: 'Pharmacies per 10,000',
      formula: 'pharmacies ÷ population × 10,000',
    },
  ],
});
const population = testDataset({
  indicators: [{ ...testDataset().indicators[0], derivedLevels: ['country'] }],
});
const groups: DossierGroup[] = [
  { dataset: pharmacies, rows: [row(pharmacies)], sources: [source] },
  { dataset: population, rows: [row(population)], sources: [source] },
];

describe('PlaceDossierComponent CSV', () => {
  it('gives each row its licence and ends with the sources, licences and computed values', async () => {
    TestBed.configureTestingModule({ providers: [...provideFakeData(), provideRouter([])] });
    const blobs: Blob[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      blobs.push(blob as Blob);
      return 'blob:test';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    try {
      const fixture = TestBed.createComponent(PlaceDossierComponent);
      fixture.componentRef.setInput('place', place);
      fixture.componentRef.setInput('groups', groups);
      await fixture.whenStable();
      [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('button')]
        .find((b) => b.textContent?.includes('CSV'))!
        .click();
      const lines = (await blobs[0].text()).replace('﻿', '').split('\r\n');
      expect(lines[0].endsWith(',attribution,licence')).toBe(true);
      expect(lines[1].endsWith(',Source: Test office (CC BY 4.0),Open Database License 1.0')).toBe(
        true,
      );
      expect(lines[2].endsWith(',Source: Test office (CC BY 4.0),CC BY 4.0')).toBe(true);
      const notes = lines.filter((l) => l.startsWith('#,'));
      expect(notes.join('\n')).toContain(
        'Dataset “Pharmacies” (xx-pharmacies); licence of this data',
      );
      expect(notes.join('\n')).toContain(
        'Dataset “Population by region” (xx-population); licence: each source’s licence below applies',
      );
      expect(notes.join('\n')).toContain(
        'Pharmacies per 10,000: computed by Clar: pharmacies ÷ population × 10,000',
      );
      expect(notes.join('\n')).toContain(
        'Population: Country values computed by Clar as sums of smaller areas',
      );
      expect(notes.filter((n) => n.includes('Source “Test statistics”'))).toHaveLength(1);
    } finally {
      vi.restoreAllMocks();
    }
  });
});

describe('PlaceDossierComponent accessibility', () => {
  async function render() {
    TestBed.configureTestingModule({ providers: [...provideFakeData(), provideRouter([])] });
    const fixture = TestBed.createComponent(PlaceDossierComponent);
    fixture.componentRef.setInput('place', place);
    fixture.componentRef.setInput('groups', groups);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('names the map button in a tooltip that keyboard focus shows, not in a title', async () => {
    const el = await render();
    const button = el.querySelector<HTMLButtonElement>('button.map-it')!;
    expect(button.getAttribute('title')).toBeNull();
    expect(button.getAttribute('aria-label')).toBe('Show Pharmacies per 10,000 on the map');
    expect(getDebugNode(button)!.injector.get(MatTooltip).message).toBe('Show on the map');
  });

  it('links to the place’s own page', async () => {
    const el = await render();
    const link = el.querySelector<HTMLAnchorElement>('a.place-page')!;
    expect(link.getAttribute('href')).toBe('/places/XX1');
    expect(link.textContent?.trim()).toBe('Open place page');
  });

  it('shows a computed map value under the mapped indicator’s row only', async () => {
    TestBed.configureTestingModule({ providers: [...provideFakeData(), provideRouter([])] });
    const fixture = TestBed.createComponent(PlaceDossierComponent);
    fixture.componentRef.setInput('place', place);
    fixture.componentRef.setInput('groups', groups);
    fixture.componentRef.setInput('activeKey', `${population.id}/population`);
    fixture.componentRef.setInput('activeNote', '% change 2020–2024 (computed): 11.1 %');
    await fixture.whenStable();
    const notes = (fixture.nativeElement as HTMLElement).querySelectorAll('li .active-note');
    expect(notes.length).toBe(1);
    expect(notes[0].closest('li')?.classList).toContain('active');
    expect(notes[0].textContent).toContain('11.1 %');
  });

  it('says that a source’s licence link opens a new tab', async () => {
    const el = await render();
    const link = el.querySelector<HTMLAnchorElement>('lx-source-attribution a[target]')!;
    expect(link.target).toBe('_blank');
    expect(link.rel).toBe('noopener');
    expect(link.textContent?.replace(/\s+/g, ' ').trim()).toBe('CC BY 4.0 (opens in a new tab)');
  });
});

describe('PlaceDossierComponent links (UX wave)', () => {
  async function render() {
    TestBed.configureTestingModule({ providers: [...provideFakeData(), provideRouter([])] });
    const fixture = TestBed.createComponent(PlaceDossierComponent);
    fixture.componentRef.setInput('place', place);
    fixture.componentRef.setInput('groups', groups);
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture;
  }

  it('links the place name to its page and gives each group its source line', async () => {
    const el = (await render()).nativeElement as HTMLElement;
    expect(el.querySelector('h2 a')?.getAttribute('href')).toBe('/places/XX1');
    // Each block names its dataset in its title and its sources in their credit, once (ADR-0124).
    expect(el.querySelector('section h3 a')?.getAttribute('href')).toBe('/datasets/xx-pharmacies');
    expect(el.querySelectorAll('lx-source-attribution')).toHaveLength(2);
    const credit = el.querySelector('lx-source-attribution a.credit')!;
    expect(credit.textContent).toContain(source.attribution);
    expect(credit.getAttribute('href')).toBe(`/about#source-${source.id}`);
  });

  it('offers each indicator in Explore and Compare at this place, and on its dataset page', async () => {
    const fixture = await render();
    const el = fixture.nativeElement as HTMLElement;
    const button = el.querySelector<HTMLButtonElement>('button.views')!;
    expect(button.getAttribute('aria-label')).toBe('Other views of Pharmacies per 10,000');
    button.click();
    fixture.detectChanges();
    await fixture.whenStable();
    const items = [...document.querySelectorAll<HTMLAnchorElement>('a[mat-menu-item]')];
    expect(items.map((a) => a.textContent?.trim())).toEqual([
      'Open in Explore',
      'This place over time',
      'Dataset page',
    ]);
    expect(items[0].getAttribute('href')).toBe(
      '/explore?dataset=xx-pharmacies&indicator=pharmacies_per_10000&level=nuts3&period=2024&place=XX1',
    );
    expect(items[1].getAttribute('href')).toBe(
      '/analytics?tab=compare&indicator=xx-pharmacies%2Fpharmacies_per_10000&places=XX1',
    );
    expect(items[2].getAttribute('href')).toBe(
      '/datasets/xx-pharmacies#indicator-pharmacies_per_10000',
    );
  });
});

describe('PlaceDossierComponent value details (ADR-0084)', () => {
  /** Museums at 3 and at 0, and a row without a value. */
  const museums = testDataset({
    id: 'xx-museums',
    title: 'Museums',
    indicators: [
      { ...testDataset().indicators[0], id: 'museums', name: 'Museums', unit: 'count' },
      { ...testDataset().indicators[0], id: 'halls', name: 'Halls', unit: 'count' },
    ],
  });

  it('puts "Details" beside every value, never beside a missing one', async () => {
    TestBed.configureTestingModule({
      providers: [...provideFakeData(testCatalog([museums, population])), provideRouter([])],
    });
    const fixture = TestBed.createComponent(PlaceDossierComponent);
    fixture.componentRef.setInput('place', place);
    fixture.componentRef.setInput('groups', [
      {
        dataset: museums,
        rows: [
          { ...row(museums), value: 3 },
          { ...row(museums), indicator: museums.indicators[1], value: null },
        ],
        sources: [source],
      },
      { dataset: population, rows: [row(population)], sources: [source] },
    ] satisfies DossierGroup[]);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const buttons = [...el.querySelectorAll('[data-testid="value-details"]')];
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Details of 3 count: Museums, North, 2024',
      'Details of 100 people: Population, North, 2024',
    ]);
    expect(buttons[0].closest('li')?.querySelector('.name')?.textContent).toBe('Museums');
  });
});

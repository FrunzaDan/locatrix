import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { LocatrixDataSource } from '../../../../core/data/data-source.service';
import { FakeDataSource, provideFakeData } from '../../../../testing/fake-data-source';
import { withSameNames } from '../../../../testing/same-names';
import { DatasetSpreadComponent } from './dataset-spread.component';

describe('DatasetSpreadComponent', () => {
  it('tells the places of a column with the same name apart by their parent', async () => {
    TestBed.configureTestingModule({
      providers: [
        ...provideFakeData(),
        { provide: LocatrixDataSource, useValue: withSameNames(new FakeDataSource()) },
        provideRouter([]),
      ],
    });
    const fixture = TestBed.createComponent(DatasetSpreadComponent);
    const places = [
      { id: 'XX1', value: 100 },
      { id: 'XX2', value: 200 },
    ];
    fixture.componentRef.setInput('bins', [
      { index: 0, low: 100, high: 200, places, farOut: false },
    ]);
    fixture.componentRef.setInput('format', String);
    fixture.componentRef.setInput('color', () => '');
    fixture.componentRef.setInput('countWords', (n: number) => `${n} places`);
    fixture.componentRef.setInput('label', 'Spread');
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    el.querySelector<HTMLButtonElement>('button')!.click();
    await fixture.whenStable();
    expect([...el.querySelectorAll('a')].map((a) => a.textContent?.trim())).toEqual([
      'Alba, East',
      'Alba, West',
    ]);
  });
});

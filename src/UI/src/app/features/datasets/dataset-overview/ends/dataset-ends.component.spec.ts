import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { LocatrixDataSource } from '../../../../core/data/data-source.service';
import { FakeDataSource, provideFakeData } from '../../../../testing/fake-data-source';
import { withSameNames } from '../../../../testing/same-names';
import { DatasetEndsComponent } from './dataset-ends.component';

describe('DatasetEndsComponent', () => {
  it('tells two places of the same name apart by their parent', async () => {
    TestBed.configureTestingModule({
      providers: [
        ...provideFakeData(),
        { provide: LocatrixDataSource, useValue: withSameNames(new FakeDataSource()) },
        provideRouter([]),
      ],
    });
    const fixture = TestBed.createComponent(DatasetEndsComponent);
    fixture.componentRef.setInput('top', [{ id: 'XX2', value: 200 }]);
    fixture.componentRef.setInput('bottom', [{ id: 'XX1', value: 100 }]);
    fixture.componentRef.setInput('total', 2);
    fixture.componentRef.setInput('format', String);
    fixture.componentRef.setInput('color', () => '');
    await fixture.whenStable();
    const names = [...(fixture.nativeElement as HTMLElement).querySelectorAll('a.name')];
    expect(names.map((a) => a.textContent?.trim())).toEqual(['Alba, West', 'Alba, East']);
  });
});

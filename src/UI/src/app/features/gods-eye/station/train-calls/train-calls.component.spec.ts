import { TestBed } from '@angular/core/testing';
import { nextDepartures } from '../../../../shared/timetable/station-calls';
import { TEST_TIMETABLE } from '../../../../testing/test-timetable';
import { TrainCallsComponent } from './train-calls.component';

describe('train calls', () => {
  it('keeps "and more" apart from a stop name that ends in a dot', async () => {
    const [first] = nextDepartures(TEST_TIMETABLE, new Set(['1']), '2026-12-14', 0);
    const [start, stop] = first.train.stops;
    const call = {
      ...first,
      train: {
        ...first.train,
        stops: [start, ...['2', '3', '4', '5'].map((station) => ({ ...stop, station }))],
      },
    };
    const names = ['Beta', 'Gamma', 'Delta Hm.', 'Epsilon'];
    const fixture = TestBed.createComponent(TrainCallsComponent);
    fixture.componentRef.setInput('calls', [call]);
    fixture.componentRef.setInput('date', '2026-12-14');
    fixture.componentRef.setInput(
      'stations',
      new Map(names.map((name, i) => [String(i + 2), { ...first.station, name }])),
    );
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'next stops: Beta, Gamma, Delta Hm., …',
    );
  });
});

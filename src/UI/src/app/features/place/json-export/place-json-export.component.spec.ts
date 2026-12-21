import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { of, Subject, throwError } from 'rxjs';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { wholePlace } from '../../../core/data/place-parts';
import { WholePlace } from '../../../interfaces/place';
import { FakeDataSource, provideFakeData } from '../../../testing/fake-data-source';
import { testPlaceContents, testPlaceFile } from '../../../testing/place-fixture';
import { PlaceJsonExportComponent } from './place-json-export.component';

describe('PlaceJsonExportComponent', () => {
  const file = testPlaceFile('XX1')!;
  const whole = wholePlace(file, testPlaceContents());
  const FAILED = /JSON file could not be made/;
  let fixture: ComponentFixture<PlaceJsonExportComponent>;
  let source: FakeDataSource;
  let saved: { name: string; blob: Blob }[];
  let notice: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideFakeData()] });
    source = TestBed.inject(LocatrixDataSource) as FakeDataSource;
    notice = vi.spyOn(TestBed.inject(MatSnackBar), 'open');
    saved = [];
    let blob: Blob | undefined;
    vi.spyOn(URL, 'createObjectURL').mockImplementation((b) => {
      blob = b as Blob;
      return 'blob:test';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      saved.push({ name: this.download, blob: blob! });
    });
    fixture = TestBed.createComponent(PlaceJsonExportComponent);
    fixture.componentRef.setInput('file', file);
    await fixture.whenStable();
  });

  afterEach(() => vi.restoreAllMocks());

  const button = () => (fixture.nativeElement as HTMLElement).querySelector('button')!;
  const said = () => (fixture.nativeElement as HTMLElement).querySelector('[role=status]')!;

  it('saves the whole place, its credits entries included, under the id of the place', async () => {
    button().click();
    await fixture.whenStable();
    expect(saved.map((s) => s.name)).toEqual(['XX1.json']);
    expect(await saved[0].blob.text()).toBe(JSON.stringify(whole));
    expect(whole.contents).toHaveLength(3);
    expect(notice).not.toHaveBeenCalled();
  });

  it('does not start a second download while the first one loads', async () => {
    const answer = new Subject<WholePlace>();
    const asked = vi.spyOn(source, 'wholePlace').mockReturnValue(answer);
    button().click();
    button().click();
    await fixture.whenStable();
    expect(button().disabled).toBe(true);
    expect(button().getAttribute('aria-busy')).toBe('true');
    button().click();
    expect(asked).toHaveBeenCalledTimes(1);

    answer.next(whole);
    await vi.waitFor(() => expect(saved).toHaveLength(1));
    await fixture.whenStable();
    expect(button().disabled).toBe(false);
  });

  it('says that it failed, saves nothing, and can be pressed again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const asked = vi
      .spyOn(source, 'wholePlace')
      .mockReturnValueOnce(throwError(() => new Error('offline')))
      .mockReturnValueOnce(of(whole));
    button().click();
    await vi.waitFor(() => expect(notice).toHaveBeenCalledTimes(1));
    await fixture.whenStable();
    expect(notice.mock.calls[0][0]).toMatch(FAILED);
    expect(said().textContent).toMatch(FAILED);
    expect(saved).toEqual([]);

    button().click();
    await vi.waitFor(() => expect(saved).toHaveLength(1));
    await fixture.whenStable();
    expect(asked).toHaveBeenCalledTimes(2);
    expect(said().textContent).not.toMatch(FAILED);
  });
});

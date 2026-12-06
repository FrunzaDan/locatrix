import { Component, input } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { IndicatorDescriptions } from '../../../interfaces/catalog';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import {
  FakeDataSource,
  provideFakeData,
  testCatalog,
  testDetails,
} from '../../../testing/fake-data-source';
import { IndicatorDescriptionComponent } from './indicator-description.component';

@Component({
  imports: [IndicatorDescriptionComponent],
  template: `<p>
    <lx-indicator-description
      datasetId="xx-population"
      [indicatorId]="indicatorId()"
      [status]="status()"
    />
  </p>`,
})
class HostComponent {
  readonly indicatorId = input('population');
  readonly status = input(true);
}

/** Descriptions that arrive only when the test sends them, to see the loading line. */
class SlowDescriptionsSource extends FakeDataSource {
  readonly sent = new Subject<IndicatorDescriptions>();
  requests: string[] = [];
  detailRequests = 0;
  override descriptions(datasetId: string) {
    this.requests.push(datasetId);
    return this.sent.asObservable();
  }
  override catalogDetails() {
    this.detailRequests++;
    return super.catalogDetails();
  }
}

const text = (el: HTMLElement) => el.textContent?.replace(/\s+/g, ' ').trim() ?? '';

async function render(
  details?: ReturnType<typeof testDetails> | null,
  inputs: Record<string, unknown> = {},
) {
  TestBed.configureTestingModule({
    imports: [HostComponent],
    providers: provideFakeData(testCatalog(), details),
  });
  const fixture = TestBed.createComponent(HostComponent);
  for (const [name, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(name, value);
  }
  await fixture.whenStable();
  return fixture;
}

describe('IndicatorDescriptionComponent (ADR-0044, wave 15 amendment)', () => {
  it("loads its dataset's descriptions after its first render, not the details, and shows the text", async () => {
    const fixture = await render();
    expect(text(fixture.nativeElement)).toBe('Residents on 1 January.');
    const store = TestBed.inject(CatalogStore);
    expect(store.descriptionsState('xx-population')?.status).toBe('loaded');
    expect(store.detailsResource.hasValue()).toBe(false);
  });

  it('reads the details instead when the page asked for them (dataset page, About)', async () => {
    const source = new SlowDescriptionsSource(testCatalog());
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [...provideFakeData(), { provide: LocatrixDataSource, useValue: source }],
    });
    TestBed.inject(CatalogStore).loadDetails();
    const fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    expect(text(fixture.nativeElement)).toBe('Residents on 1 January.');
    expect(source.requests).toEqual([]);
    expect(source.detailRequests).toBe(1);
  });

  it('shows a loading line until the descriptions arrive, asking for them once', async () => {
    const source = new SlowDescriptionsSource(testCatalog());
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [...provideFakeData(), { provide: LocatrixDataSource, useValue: source }],
    });
    const fixture = TestBed.createComponent(HostComponent);
    // Not whenStable: the pending details keep the app unstable. Render, run the after-render hook, render again.
    fixture.detectChanges();
    TestBed.tick();
    fixture.detectChanges();
    expect(text(fixture.nativeElement)).toBe('Loading the description…');
    expect(source.requests).toEqual(['xx-population']);

    source.sent.next({ population: 'Residents on 1 January.' });
    await fixture.whenStable();
    expect(text(fixture.nativeElement)).toBe('Residents on 1 January.');
  });

  it('shows an error line with status when the descriptions fail', async () => {
    const fixture = await render(null);
    const line = (fixture.nativeElement as HTMLElement).querySelector('[role="status"]');
    expect(text(line as HTMLElement)).toBe(
      'The description could not be loaded. Reload the page to try again.',
    );
  });

  it('shows nothing for an indicator the details do not describe, or without status lines', async () => {
    expect(text((await render(undefined, { indicatorId: 'other' })).nativeElement)).toBe('');
    TestBed.resetTestingModule();
    expect(text((await render(null, { status: false })).nativeElement)).toBe('');
  });
});

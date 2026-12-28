import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Clipboard } from '@angular/cdk/clipboard';
import { Dialog } from '@angular/cdk/dialog';
import { provideRouter } from '@angular/router';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import { CatalogStore } from '../../core/stores/catalog-store.service';
import { GeographyStore } from '../../core/stores/geography-store.service';
import { FakeDataSource, provideFakeData } from '../../testing/fake-data-source';
import { placeCatalog } from '../../testing/place-fixture';
import { SharePlaceComponent } from './share-place.component';

@Component({
  selector: 'lx-host',
  imports: [SharePlaceComponent],
  template: '<lx-share-place [placeId]="id" />',
})
class HostComponent {
  id = 'XX1';
}

/** A 2D context that records what is drawn; the test runner has no canvas. */
function fakeContext(texts: string[]): CanvasRenderingContext2D {
  return {
    font: '',
    fillStyle: '',
    textBaseline: 'top',
    measureText: (t: string) => ({ width: t.length * 8 }),
    fillRect: () => undefined,
    fillText: (t: string) => texts.push(t),
  } as unknown as CanvasRenderingContext2D;
}

async function openDialog(placeId: string, texts: string[], ready = 'textarea') {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(fakeContext(texts) as never);
  const catalog = placeCatalog();
  TestBed.configureTestingModule({
    providers: [
      ...provideFakeData(catalog),
      { provide: LocatrixDataSource, useValue: new FakeDataSource(catalog) },
      provideRouter([]),
    ],
  });
  const store = TestBed.inject(CatalogStore);
  const geography = TestBed.inject(GeographyStore);
  const fixture = TestBed.createComponent(HostComponent);
  fixture.componentInstance.id = placeId;
  fixture.detectChanges();
  await fixture.whenStable();
  expect(store.catalog()).toBeTruthy();
  expect(geography.entities().length).toBeGreaterThan(0);
  fixture.nativeElement.querySelector('button').click();
  // The dialog's code loads on first use: wait until it is open and its values are drawn.
  for (let i = 0; i < 100 && !document.querySelector(`lx-share-dialog ${ready}`); i++) {
    await new Promise((r) => setTimeout(r, 20));
    await fixture.whenStable();
    fixture.detectChanges();
  }
  return { fixture, panel: () => document.querySelector('lx-share-dialog') as HTMLElement | null };
}

describe('ShareDialogComponent', () => {
  afterEach(() => {
    TestBed.inject(Dialog).closeAll();
    vi.restoreAllMocks();
  });

  it('opens a labelled modal dialog with the card, the link and the embed code', async () => {
    const texts: string[] = [];
    const { panel } = await openDialog('XX1', texts);
    const el = panel()!;
    expect(el).toBeTruthy();
    const frame = document.querySelector('.cdk-dialog-container') as HTMLElement;
    expect(frame.getAttribute('role')).toBe('dialog');
    expect(frame.getAttribute('aria-modal')).toBe('true');
    expect(frame.getAttribute('aria-labelledby')).toBe('lx-share-title');
    expect(el.querySelector('canvas')?.getAttribute('aria-label')).toContain('North');
    expect(el.querySelector('lx-copy-link')).toBeTruthy();
    const code = el.querySelector('textarea')!.value;
    expect(code).toContain('/embed/chart?place=XX1&amp;dataset=xx-income&amp;indicator=income');
    expect(code).toContain('title="');
  });

  it('copies the address it shows, not the one of the tab the page is on', async () => {
    const { panel } = await openDialog('XX1', []);
    const copy = vi.spyOn(TestBed.inject(Clipboard), 'copy').mockReturnValue(true);
    const shown = panel()!.querySelector('code.address')!.textContent!.trim();
    panel()!.querySelector<HTMLButtonElement>('lx-copy-link button')!.click();
    expect(shown).toMatch(/\/places\/XX1$/);
    expect(copy).toHaveBeenCalledWith(shown);
  });

  it('draws the place, its values with period and source, and the licence line on the canvas', async () => {
    const texts: string[] = [];
    await openDialog('XX1', texts);
    expect(texts).toContain('North');
    expect(texts.some((t) => t.includes('2024') && t.includes('Test statistics'))).toBe(true);
    expect(texts.some((t) => t.includes('CC BY 4.0'))).toBe(true);
    expect(texts.some((t) => t.includes('/places/XX1'))).toBe(true);
  });

  it('shows the closing button first, and closes on it', async () => {
    const { panel } = await openDialog('XX1', []);
    (panel()!.querySelector('button[aria-label="Close"]') as HTMLButtonElement).click();
    await new Promise((r) => setTimeout(r, 0));
    expect(panel()).toBeNull();
  });

  it('says so when the place has no values for a card, and still offers the link', async () => {
    const { panel } = await openDialog('NOWHERE', [], 'lx-copy-link');
    const el = panel()!;
    expect(el.querySelector('canvas')).toBeNull();
    expect(el.textContent).toContain('no values to put on a card');
    expect(el.querySelector('lx-copy-link')).toBeTruthy();
    expect(el.querySelector('textarea')).toBeNull();
  });

  it('hides the share-sheet button when the browser cannot share files', async () => {
    const { panel } = await openDialog('XX1', []);
    const labels = [...panel()!.querySelectorAll('button')].map((b) => b.textContent?.trim());
    expect(labels).toContain('Download PNG');
    expect(labels.some((l) => l?.startsWith('Share'))).toBe(false);
  });
});

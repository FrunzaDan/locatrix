import { TestBed } from '@angular/core/testing';
import { Component } from '@angular/core';
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { SAVED_VIEWS_STORAGE, SavedViewsService } from '../../../core/stores/saved-views.service';
import { SaveViewComponent } from './save-view.component';
import { SaveViewDialogComponent } from './save-view-dialog.component';

@Component({
  imports: [SaveViewComponent],
  template: '<lx-save-view name="Population, 2024" />',
})
class HostComponent {}

describe('SaveViewComponent', () => {
  it('says "Save view", then "Saved view" once the address shown is saved', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'explore', component: HostComponent }]),
        { provide: SAVED_VIEWS_STORAGE, useValue: null },
      ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/explore?dataset=pop');
    const button = harness.routeNativeElement!.querySelector('button')!;
    expect(button.textContent).toContain('Save view');
    expect(button.getAttribute('aria-haspopup')).toBe('dialog');
    TestBed.inject(SavedViewsService).save('Mine', '/explore?dataset=pop');
    await harness.fixture.whenStable();
    expect(button.textContent).toContain('Saved view');
  });
});

describe('SaveViewDialogComponent', () => {
  async function render(
    name: string,
    url = '/explore?dataset=pop',
    before: (views: SavedViewsService) => void = () => undefined,
  ) {
    const closed: unknown[] = [];
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: SAVED_VIEWS_STORAGE, useValue: null },
        { provide: DIALOG_DATA, useValue: { url, name } },
        { provide: DialogRef, useValue: { close: () => closed.push(true) } },
      ],
    });
    before(TestBed.inject(SavedViewsService));
    const fixture = TestBed.createComponent(SaveViewDialogComponent);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const submit = async () => {
      el.querySelector('form')!.dispatchEvent(new Event('submit'));
      await fixture.whenStable();
    };
    return { fixture, el, closed, submit, views: TestBed.inject(SavedViewsService) };
  }

  it('offers the suggested name and saves the address under it', async () => {
    const { el, closed, submit, views } = await render('Population, 2024');
    expect(el.querySelector('input')!.value).toBe('Population, 2024');
    expect(el.querySelector('h2')!.textContent).toContain('Save view');
    await submit();
    expect(views.views()).toEqual([
      expect.objectContaining({ name: 'Population, 2024', url: '/explore?dataset=pop' }),
    ]);
    expect(closed.length).toBe(1);
  });

  it('says why an empty name is not saved, and stays open', async () => {
    const { fixture, el, closed, submit, views } = await render('Population');
    const input = el.querySelector('input')!;
    input.value = '  ';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    await submit();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Give the view a name.');
    expect(views.views()).toEqual([]);
    expect(closed.length).toBe(0);
  });

  it('renames a view already saved', async () => {
    const { el, submit, views } = await render('Old', undefined, (v) =>
      v.save('Old', '/explore?dataset=pop'),
    );
    expect(el.querySelector('h2')!.textContent).toContain('Rename saved view');
    const input = el.querySelector('input')!;
    input.value = 'New';
    input.dispatchEvent(new Event('input'));
    await submit();
    expect(views.views().map((v) => v.name)).toEqual(['New']);
  });
});

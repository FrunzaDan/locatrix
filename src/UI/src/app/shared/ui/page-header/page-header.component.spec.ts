import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { NAME_ATTRIBUTE } from '../view-transition/view-transition';
import { PageHeaderComponent } from './page-header.component';

@Component({
  imports: [PageHeaderComponent],
  template: `<lx-page-header title="Sibiu" eyebrow="County" subtitle="A place" />`,
})
class Page {}

describe('PageHeaderComponent', () => {
  it('shows the eyebrow, title and subtitle', () => {
    const fixture = TestBed.createComponent(Page);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('.eyebrow')?.textContent?.trim()).toBe('County');
    expect(el.querySelector('h1')?.textContent?.trim()).toBe('Sibiu');
    expect(el.querySelector('p')?.textContent?.trim()).toBe('A place');
  });

  it('names its title for the page, so a card pressed before morphs into it', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: 'places/:id', component: Page }])],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/places/RO_1');
    const h1 = harness.routeNativeElement!.querySelector('h1')!;
    expect(h1.getAttribute(NAME_ATTRIBUTE)).toBe('lx-title-places-RO_1');
  });
});

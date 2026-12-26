import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { OpenInComponent } from './open-in.component';

describe('OpenInComponent', () => {
  function render(inputs: Record<string, unknown>): HTMLElement {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(OpenInComponent);
    fixture.componentRef.setInput('indicator', { datasetId: 'd1', indicatorId: 'i1' });
    for (const [k, v] of Object.entries(inputs)) {
      fixture.componentRef.setInput(k, v);
    }
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }
  const hrefs = (el: HTMLElement) =>
    [...el.querySelectorAll('a')].map((a) => decodeURIComponent(a.getAttribute('href') ?? ''));

  it("links to God's Eye, Compare and the dataset page with the view's period and place", () => {
    const h = hrefs(render({ period: '2020', place: 'RO121' }));
    expect(h[0]).toBe('/gods-eye?layer=d1/i1&period=2020&place=RO121');
    expect(h[1]).toBe('/analytics?tab=compare&indicator=d1/i1&places=RO121');
    expect(h[2]).toBe('/datasets/d1#indicator-i1');
  });

  it('opens Explore first where the page asks for it, at the level drawn', () => {
    const h = hrefs(render({ showExplore: true, level: 'nuts3', period: '2020', place: 'RO121' }));
    expect(h).toHaveLength(4);
    expect(h[0]).toBe('/explore?dataset=d1&indicator=i1&level=nuts3&period=2020&place=RO121');
    expect(h[1]).toContain('/gods-eye');
  });

  it('leaves Compare out on the Compare page', () => {
    expect(hrefs(render({ showCompare: false })).length).toBe(2);
  });
});

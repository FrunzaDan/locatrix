import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideFakeData } from '../../testing/fake-data-source';
import { GodsEyeComponent } from './gods-eye.component';

async function open(url: string): Promise<HTMLElement> {
  TestBed.configureTestingModule({
    providers: [
      ...provideFakeData(),
      provideRouter(
        [{ path: 'gods-eye', component: GodsEyeComponent }],
        withComponentInputBinding(),
      ),
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url, GodsEyeComponent);
  await harness.fixture.whenStable();
  harness.detectChanges();
  await harness.fixture.whenStable();
  return harness.routeNativeElement as HTMLElement;
}

describe("God's Eye: where a value sits (roadmap D3)", () => {
  it('ends the layer’s legend with the strip of every region’s value', async () => {
    const el = await open('/gods-eye?layer=xx-population/population');
    const strip = el.querySelector('lx-map-legend lx-distribution-strip')!;
    expect(strip).not.toBeNull();
    expect(strip.querySelector('.lx-visually-hidden')?.textContent?.trim()).toBe(
      'Values of 2 regions, from 100 people to 200 people',
    );
    expect(strip.querySelector('.marker')).toBeNull();
  });

  it('marks the selected place on it and says where it sits', async () => {
    const el = await open('/gods-eye?layer=xx-population/population&place=XX1');
    const strip = el.querySelector('lx-map-legend lx-distribution-strip')!;
    expect(strip.querySelector('.key')?.textContent).toContain('North');
    expect(strip.querySelector('.words')?.textContent?.trim()).toBe('Lower than 100% of regions');
  });
});

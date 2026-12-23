import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { OverlayFeature, OverlayInfo } from '../../../../interfaces/catalog';
import { testOverlay } from '../../../../testing/fake-data-source';
import { GodsEyeCamera } from '../../gods-eye-camera.service';
import { GodsEyeOverlays } from '../../gods-eye-overlays.service';
import { GodsEyeViewport } from '../../gods-eye-viewport.service';
import { OverlayEntry, overlayEntry } from '../../overlay-entry';
import { GodsEyeYearPulse, MAX_YEAR_PULSES } from './gods-eye-year-pulse.service';

const event = (id: string, date: string, lng: number, size = 3): OverlayFeature => ({
  type: 'Feature',
  id,
  properties: { id, name: id, kind: 'synoptic', date, size },
  geometry: { type: 'Point', coordinates: [lng, 45] },
});

describe('GodsEyeYearPulse', () => {
  const info = (sized: boolean): OverlayInfo =>
    testOverlay({
      period: '2023–2025',
      time: { property: 'date', resolution: 'year' },
      style: {
        colorBy: 'kind',
        categories: testOverlay().style.categories,
        ...(sized ? { sizeBy: 'size', sizeDomain: [0, 100] as const } : {}),
      },
    });

  function setup(features: readonly OverlayFeature[], sized = false) {
    const overlay = info(sized);
    const entryAt = (year: string, hidden?: readonly string[], active = true): OverlayEntry =>
      overlayEntry(overlay, {
        all: [overlay],
        active,
        file: { type: 'FeatureCollection', features: [...features] },
        tilesFailed: false,
        measureId: undefined,
        yearAsked: year,
        hidden,
      });
    const entries = signal<readonly OverlayEntry[]>([entryAt('2025')]);
    const pulse = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        GodsEyeYearPulse,
        { provide: GodsEyeOverlays, useValue: { overlayEntries: entries } },
        { provide: GodsEyeCamera, useValue: { map: () => ({ pulse }) } },
        { provide: GodsEyeViewport, useValue: { box: signal([20, 40, 30, 50]) } },
      ],
    });
    const service = TestBed.inject(GodsEyeYearPulse);
    service.pulseYears();
    return {
      pulse,
      show: (...at: Parameters<typeof entryAt>) => {
        entries.set([entryAt(...at)]);
        service.pulseYears();
      },
    };
  }

  it('rings the features in view of another year, once', () => {
    const { pulse, show } = setup([
      event('a', '2024-05-01', 25),
      event('away', '2024-05-01', 5),
      event('b', '2025-05-01', 26),
    ]);
    expect(pulse).not.toHaveBeenCalled();
    show('2024');
    show('2024');
    expect(pulse.mock.calls.map(([lng, lat]) => [lng, lat])).toEqual([[25, 45]]);
  });

  it('rings no kind switched off, and nothing when a layer is switched on again', () => {
    const { pulse, show } = setup([event('a', '2024-05-01', 25)]);
    show('2024', ['synoptic']);
    show('2023', undefined, false);
    show('2024');
    expect(pulse).not.toHaveBeenCalled();
  });

  it('rings the largest of a crowded year, and none where no value ranks them', () => {
    const many = Array.from({ length: MAX_YEAR_PULSES + 5 }, (_, i) =>
      event(`e${i}`, '2024-01-01', 21 + i / 100, i),
    );
    const sized = setup(many, true);
    sized.show('2024');
    expect(sized.pulse).toHaveBeenCalledTimes(MAX_YEAR_PULSES);
    expect(sized.pulse.mock.calls[0][0]).toBeCloseTo(21 + (many.length - 1) / 100, 6);
    TestBed.resetTestingModule();
    const plain = setup(many);
    plain.show('2024');
    expect(plain.pulse).not.toHaveBeenCalled();
  });
});

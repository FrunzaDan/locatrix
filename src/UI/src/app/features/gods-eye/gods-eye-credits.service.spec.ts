import { FakeDataSource } from '../../testing/fake-data-source';
import { OverlayDataSource } from '../../testing/gods-eye-overlay-data';
import { openGodsEye } from '../../testing/gods-eye-page';
import { timetableCatalog } from '../../testing/test-timetable-catalog';
import { GodsEyeCredits } from './gods-eye-credits.service';
import { TimetableClock } from './timetable/timetable-clock.service';

describe("God's Eye credits", () => {
  it('name the tracks of the scheduled trains only while the trains are on', async () => {
    const { el, state, stable } = await openGodsEye(
      '/gods-eye?trains=1',
      new FakeDataSource(timetableCatalog(true)),
    );
    const names = () =>
      state(GodsEyeCredits)
        .sources()
        .map((s) => s.name);
    await stable();
    expect(names()).toContain('Track map');
    expect(el.querySelector('footer lx-source-attribution')?.textContent).toContain(
      '© Track mappers',
    );
    // Each source once, though the fill and the timetable share one.
    expect(new Set(names()).size).toBe(names().length);
    state(TimetableClock).setEnabled(false);
    await stable();
    expect(names()).not.toContain('Track map');
  });

  it('name no tracks where none are published', async () => {
    const { state, stable } = await openGodsEye(
      '/gods-eye?trains=1',
      new FakeDataSource(timetableCatalog()),
    );
    await stable();
    expect(
      state(GodsEyeCredits)
        .sources()
        .map((s) => s.name),
    ).not.toContain('Track map');
  });

  describe('of a downloaded image', () => {
    const page = (query: string) =>
      openGodsEye(`/gods-eye?layer=xx-population/population&${query}`, new OverlayDataSource());

    it('explain what is drawn over the areas, without the kinds switched off', async () => {
      const { state, stable } = await page('overlays=xx-stations&ohide=xx-stations:synoptic');
      await stable();
      const layers = state(GodsEyeCredits).imageFooter()?.layers ?? [];
      expect(layers).toHaveLength(1);
      expect(layers[0].marks.length).toBeGreaterThan(0);
      expect(layers[0].marks.map((m) => m.label)).not.toContain('Synoptic');
      expect(layers[0].notes).toContain('kinds shown: 1 of 2');
    });

    it('have the marks of the layer on the map', async () => {
      const { state, stable, map } = await page('overlays=xx-stations');
      await stable();
      const drawn = map()
        .featureLayers()
        .find((l) => l.id === 'xx-stations')!;
      const color = drawn.color as { colors: Record<string, string>; fallback: string };
      const marks = state(GodsEyeCredits).imageFooter()?.layers?.[0].marks ?? [];
      // One station is synoptic, the other says no kind; none is of the category "climate".
      expect(marks.map((m) => m.color)).toEqual([color.colors['synoptic'], color.fallback]);
      expect(marks.every((m) => m.shape === 'disc')).toBe(true);
    });

    it('say nothing of layers when none is on', async () => {
      const { state, stable } = await page('');
      await stable();
      expect(state(GodsEyeCredits).imageFooter()?.layers).toEqual([]);
    });
  });
});

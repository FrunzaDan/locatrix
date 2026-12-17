import { BasemapOption } from '../../core/config/app-config.constants';
import { basemapsAt } from '../../../environments/basemaps';
import { defaultBasemapId } from './gods-eye-basemap.service';

describe("God's Eye default basemap", () => {
  const option = (id: string, godsEyeDefault?: boolean): BasemapOption => ({
    id,
    label: id,
    sources: [],
    ...(godsEyeDefault ? { godsEyeDefault } : {}),
  });

  it('opens with the basemap marked as its default', () => {
    expect(defaultBasemapId([option('light'), option('detailed', true)])).toBe('detailed');
  });

  it('opens with the first when none is marked, and with none when there is none', () => {
    expect(defaultBasemapId([option('light'), option('detailed')])).toBe('light');
    expect(defaultBasemapId([])).toBeNull();
  });

  it("is the detailed basemap in the app's configuration (owner, 2026-12-16)", () => {
    expect(defaultBasemapId(basemapsAt('basemap/'))).toBe('detailed');
  });
});

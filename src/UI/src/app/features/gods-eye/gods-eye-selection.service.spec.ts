import { TestBed } from '@angular/core/testing';
import { openGodsEye, TwoLevelDataSource } from '../../testing/gods-eye-page';
import { GodsEyeArea } from './area/gods-eye-area.service';
import { GodsEyePlace } from './gods-eye-place.service';
import { GodsEyeSelection } from './gods-eye-selection.service';

// Selecting a place while the drawn area's report covers its details.

describe('GodsEyeSelection with an area report open', () => {
  afterEach(() => TestBed.resetTestingModule());

  async function open() {
    const page = await openGodsEye(
      '/gods-eye?place=XX1&area=c:0.5,0.5,10',
      new TwoLevelDataSource(),
    );
    const area = page.state(GodsEyeArea);
    area.openReport();
    await page.stable();
    expect(area.reportOpen()).toBe(true);
    return { ...page, area, place: page.state(GodsEyePlace), select: page.state(GodsEyeSelection) };
  }

  it('shows the place already selected when it is gone to again', async () => {
    const { area, place, select } = await open();
    select.goToPlace('XX1');
    expect([area.reportOpen(), place.selectedId()]).toEqual([false, 'XX1']);
    expect(area.shape()).not.toBeNull();
  });

  it('shows the selected place on a click instead of unselecting it; the next click unselects', async () => {
    const { area, place, select } = await open();
    select.selectPlace('XX1');
    expect([area.reportOpen(), place.selectedId()]).toEqual([false, 'XX1']);
    select.selectPlace('XX1');
    expect(place.selectedId()).toBeNull();
  });
});

import { framePadding, narrowPadding, SHEET } from './panel-room';

describe('framePadding', () => {
  const wide = { width: 1176, height: 800, controlsRight: 56 };

  it('clears the layer panel, or the wider table, and the right column', () => {
    expect(framePadding('panel', wide)).toEqual({ top: 40, bottom: 40, left: 340, right: 420 });
    expect(framePadding('table', { width: 1600, height: 800, controlsRight: 56 })).toMatchObject({
      left: 560,
      right: 420,
    });
  });

  it('keeps the wide-screen room until the stage is measured', () => {
    expect(framePadding('table', null)).toMatchObject({ left: 560, right: 420 });
    expect(framePadding(null, null)).toMatchObject({ left: 28, right: 420 });
  });

  it('follows the measured controls, wider in another language', () => {
    expect(framePadding('panel', { width: 1600, height: 800, controlsRight: 158 }).right).toBe(522);
  });

  it('always leaves the map some room: a padding wider than the map would not move it at all', () => {
    for (const width of [697, 760, 900, 1000]) {
      for (const left of ['panel', 'table', null] as const) {
        const p = framePadding(left, { width, height: 800, controlsRight: 56 });
        expect(p.left + p.right).toBeLessThanOrEqual(width - 199);
      }
    }
  });

  it('frames beside the table alone where the right column stands under it, above the timeline', () => {
    const laptop = { width: 1014, height: 726, controlsRight: 56 };
    expect(framePadding('table', laptop)).toEqual({ top: 40, bottom: 40, left: 560, right: 72 });
    expect(framePadding('table', laptop, 110).bottom).toBe(170);
    // The narrowest wide layout still leaves the map a column of its own.
    const least = framePadding('table', { width: 695, height: 480, controlsRight: 56 });
    expect(695 - least.left - least.right).toBeGreaterThan(250);
    // The layer panel is narrow enough to keep the column on the right.
    expect(framePadding('panel', laptop).right).toBeGreaterThan(300);
  });
});

describe('narrowPadding', () => {
  const phone = { width: 372, height: 772, controlsRight: 56 };

  it('leaves room for the map’s buttons above, and the same on the other sides, while no sheet is open', () => {
    expect(narrowPadding(false, phone)).toEqual({ top: 64, bottom: 24, left: 24, right: 24 });
  });

  it('keeps a place above the sheet, whose height the stylesheet takes from the same numbers', () => {
    const { top, bottom } = narrowPadding(true, phone);
    const sheetTop = 772 - SHEET.bottom - (772 * SHEET.heightPercent) / 100;
    expect(772 - bottom).toBeLessThan(sheetTop);
    // MapLibre needs some map left, on the smallest stage too (480 px).
    expect(772 - bottom - top).toBeGreaterThan(200);
    const least = narrowPadding(true, { ...phone, height: 480 });
    expect(480 - least.top - least.bottom).toBeGreaterThan(100);
  });
});

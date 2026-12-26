import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideFakeData } from '../../../testing/fake-data-source';
import { FindResultsComponent } from './find-results.component';
import { FindRow } from './find-table';

const row = (id: string): FindRow => ({
  id,
  name: id,
  parentId: null,
  parentName: '',
  values: [],
  flags: [],
  parentValues: [],
});
const rows = (...ids: string[]) => ids.map(row);

async function render(inputs: Record<string, unknown> = {}) {
  TestBed.configureTestingModule({ providers: [...provideFakeData(), provideRouter([])] });
  const fixture = TestBed.createComponent(FindResultsComponent);
  const all = {
    rows: rows('A1', 'B2', 'C3', 'D4'),
    columns: [],
    filename: 'x.csv',
    notes: [],
    comparable: true,
    ...inputs,
  };
  for (const [name, value] of Object.entries(all)) {
    fixture.componentRef.setInput(name, value);
  }
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const boxes = () => [...el.querySelectorAll<HTMLInputElement>('input.tick')];
  return {
    el,
    fixture,
    boxes,
    tick: async (index: number) => {
      boxes()[index].click();
      await fixture.whenStable();
    },
    ticked: () => boxes().map((b) => b.checked),
    said: () => el.querySelector('[role="status"]')?.textContent ?? '',
    link: () => el.querySelector('[data-testid="find-compare"]')?.getAttribute('href') ?? null,
  };
}

describe('FindResultsComponent', () => {
  it('opens the ticked places side by side, from two on', async () => {
    const { tick, said, link } = await render();
    expect(said()).toContain('tick up to 3');
    await tick(1);
    expect(said()).toContain('Ticked 1 of 3 – B2.');
    expect(link()).toBeNull();
    await tick(0);
    expect(said()).toContain('Ticked 2 of 3 – B2, A1.');
    expect(decodeURIComponent(link()!)).toBe('/compare?places=B2,A1');
  });

  it('refuses a fourth and says why again, with the box still reachable', async () => {
    const { tick, boxes, ticked, said } = await render();
    for (const i of [0, 1, 2]) {
      await tick(i);
    }
    const why = said();
    expect(why).toContain('untick one to choose another');
    expect(boxes()[3].disabled).toBe(false);
    expect(boxes()[3].getAttribute('aria-disabled')).toBe('true');
    expect(boxes()[3].getAttribute('aria-describedby')).toBeTruthy();
    await tick(3);
    expect(ticked()).toEqual([true, true, true, false]);
    expect(said()).not.toBe(why);
    expect(said().trim()).toBe(why.trim());
    await tick(0);
    await tick(3);
    expect(ticked()).toEqual([false, true, true, true]);
  });

  it('drops the tick of a place the results no longer list', async () => {
    const { tick, fixture, said, link } = await render();
    await tick(0);
    await tick(1);
    fixture.componentRef.setInput('rows', rows('B2', 'C3'));
    await fixture.whenStable();
    expect(said()).toContain('Ticked 1 of 3 – B2.');
    expect(link()).toBeNull();
  });

  it('unticks all, with the focus on the table', async () => {
    const { el, tick, ticked, fixture } = await render();
    document.body.append(el);
    await tick(0);
    const clear = [...el.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Untick'),
    )!;
    clear.focus();
    clear.click();
    await fixture.whenStable();
    expect(ticked()).not.toContain(true);
    expect(document.activeElement).toBe(el.querySelector('.table-scroll'));
    el.remove();
  });

  it('has nothing to tick where the Compare page does not take the places', async () => {
    const { boxes, said } = await render({ comparable: false });
    expect(boxes()).toHaveLength(0);
    expect(said()).toBe('');
    TestBed.resetTestingModule();
    expect((await render({ unknown: true })).boxes()).toHaveLength(0);
    TestBed.resetTestingModule();
    expect((await render({ rows: rows('A1') })).boxes()).toHaveLength(0);
  });
});

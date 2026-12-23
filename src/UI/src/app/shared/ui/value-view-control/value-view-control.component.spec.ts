import { TestBed } from '@angular/core/testing';
import { PUBLISHED, ValueView, ViewOption } from '../../analytics/value-view';
import { ValueViewControlComponent } from './value-view-control.component';

const published: ViewOption = { kind: 'published', label: 'As published', view: PUBLISHED };
const change: ViewOption = {
  kind: 'change',
  label: 'Change since …',
  choiceLabel: 'Since',
  choices: [
    { value: '2023', label: '2023' },
    { value: '2020', label: '2020' },
  ],
  view: { kind: 'change', from: '2023' },
};

async function render(
  options: readonly ViewOption[],
  view: ValueView,
  disabled: string | null = null,
) {
  TestBed.configureTestingModule({ imports: [ValueViewControlComponent] });
  const fixture = TestBed.createComponent(ValueViewControlComponent);
  fixture.componentRef.setInput('options', options);
  fixture.componentRef.setInput('view', view);
  fixture.componentRef.setInput('disabledReason', disabled);
  const emitted: ValueView[] = [];
  fixture.componentInstance.viewChange.subscribe((v) => emitted.push(v));
  await fixture.whenStable();
  return { fixture, el: fixture.nativeElement as HTMLElement, emitted };
}

describe('ValueViewControlComponent', () => {
  it('renders nothing while the published values are the only option', async () => {
    const { el } = await render([published], PUBLISHED);
    expect(el.querySelector('mat-select')).toBeNull();
    expect(el.textContent?.trim()).toBe('');
  });

  it('shows the kinds, and the chosen kind’s own select', async () => {
    const { el } = await render([published, change], { kind: 'change', from: '2020' });
    const selects = el.querySelectorAll('mat-select');
    expect(selects.length).toBe(2);
    expect(el.textContent).toContain('Values');
    expect(el.textContent).toContain('Since');
    expect(selects[1].textContent).toContain('2020');
  });

  it('says why it is disabled', async () => {
    const { el } = await render([published, change], PUBLISHED, 'Two indicators: published.');
    expect(el.querySelector('mat-select')?.getAttribute('aria-disabled')).toBe('true');
    expect(el.textContent).toContain('Two indicators: published.');
  });

  it('offers the first period that can be compared after a break in the series', async () => {
    const view: ValueView = { kind: 'change', from: '2020' };
    const { fixture, el, emitted } = await render([published, change], view);
    expect(el.querySelector('button')).toBeNull();
    fixture.componentRef.setInput('broken', {
      text: 'Why no change is given.',
      view: { kind: 'change', from: '2023' },
    });
    await fixture.whenStable();
    const button = el.querySelector<HTMLButtonElement>('button')!;
    expect(button.textContent?.trim()).toBe('Compare from 2023');
    button.click();
    expect(emitted).toEqual([{ kind: 'change', from: '2023' }]);
    // The new method has one period only: nothing to offer.
    fixture.componentRef.setInput('broken', { text: 'Why no change is given.', view: null });
    await fixture.whenStable();
    expect(el.querySelector('button')).toBeNull();
  });
});

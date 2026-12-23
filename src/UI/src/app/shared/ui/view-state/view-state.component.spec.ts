import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ICONS } from '../../../core/config/icons.constants';
import { DataVersionError, DataVersionState } from '../../../core/data/contract-version';
import { EmptyReason, ViewSkeleton, ViewStateComponent } from './view-state.component';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ViewStateComponent],
  template: `<lx-view-state
    [kind]="kind()"
    [skeleton]="skeleton()"
    [reason]="reason()"
    [reloadHint]="hint()"
    message="Hello"
  >
    <button action type="button">Clear filters</button>
  </lx-view-state>`,
})
class HostComponent {
  readonly kind = signal<'loading' | 'error' | 'empty'>('loading');
  readonly skeleton = signal<ViewSkeleton>('none');
  readonly reason = signal<EmptyReason>('none');
  readonly hint = signal(false);
}

describe('ViewStateComponent', () => {
  async function render() {
    const fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const set = async (kind: 'loading' | 'error' | 'empty', skeleton: ViewSkeleton = 'none') => {
      fixture.componentInstance.kind.set(kind);
      fixture.componentInstance.skeleton.set(skeleton);
      await fixture.whenStable();
    };
    return { el, set, host: fixture.componentInstance, settle: () => fixture.whenStable() };
  }

  it('says it is loading, with no shapes by default and no action', async () => {
    const { el } = await render();
    expect(el.querySelector('[role="status"]')?.textContent?.trim()).toBe('Hello');
    expect(el.querySelector('.skeleton')).toBeNull();
    expect(el.querySelector<HTMLElement>('.actions')?.hidden).toBe(true);
  });

  it('draws the skeleton asked for, hidden from screen readers', async () => {
    const { el, set } = await render();
    for (const shape of ['lines', 'cards', 'chart', 'map', 'table'] as const) {
      await set('loading', shape);
      const skeleton = el.querySelector(`.skeleton.${shape}`);
      expect(skeleton, shape).not.toBeNull();
      expect(skeleton?.getAttribute('aria-hidden')).toBe('true');
      expect(el.querySelector('lx-view-state')?.classList).toContain('with-skeleton');
    }
  });

  it('never draws shapes for an error or an empty state, and shows the page’s action there', async () => {
    const { el, set } = await render();
    await set('error', 'cards');
    expect(el.querySelector('.skeleton')).toBeNull();
    expect(el.querySelector('[role="alert"]')?.textContent?.trim()).toBe('Hello');
    expect(el.querySelector<HTMLElement>('.actions')?.hidden).toBe(false);
    expect(el.querySelector('.actions button')?.textContent).toBe('Clear filters');
    await set('empty', 'lines');
    expect(el.querySelector('.skeleton')).toBeNull();
    expect(el.querySelector('.actions button')).not.toBeNull();
  });

  it('shows a different icon for each kind of empty state, and for an error', async () => {
    const { el, set, host, settle } = await render();
    const path = () => el.querySelector('.disc path')?.getAttribute('d');
    await set('error');
    expect(path()).toBe(ICONS.cloud_off);
    await set('empty');
    expect(path()).toBe(ICONS.inbox);
    for (const [reason, icon] of [
      ['no-match', 'search_off'],
      ['no-data', 'grid_off'],
      ['choose', 'touch_app'],
    ] as const) {
      host.reason.set(reason);
      await settle();
      expect(path(), reason).toBe(ICONS[icon]);
    }
  });

  it('says to reload after an error, and not for an empty state', async () => {
    const { el, set, host } = await render();
    host.hint.set(true);
    await set('error');
    expect(el.querySelector('.more')?.textContent).toBe('Reload the page to try again.');
    await set('empty');
    expect(el.querySelector('.more')).toBeNull();
  });

  it('says the data is newer than the app when the data source refused a file of another version', async () => {
    const { el, set } = await render();
    await set('error');
    expect(el.querySelector('.more')).toBeNull();

    TestBed.inject(DataVersionState).report(new DataVersionError('catalog.json', 5, true));
    await set('error');
    expect(el.querySelector('[role="alert"] .more')?.textContent).toContain(
      'newer than this version of the app',
    );
    await set('loading');
    expect(el.querySelector('.more')).toBeNull();
  });
});

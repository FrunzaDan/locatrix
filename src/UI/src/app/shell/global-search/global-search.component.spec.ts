import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { APP_CONFIG } from '../../core/config/app-config.constants';
import { LocatrixDataSource } from '../../core/data/data-source.service';
import { FakeDataSource, TEST_CONFIG } from '../../testing/fake-data-source';
import { GlobalSearchComponent } from './global-search.component';

@Component({ template: '' })
class StubPageComponent {}

describe('GlobalSearchComponent', () => {
  let fixture: ComponentFixture<GlobalSearchComponent>;
  let el: HTMLElement;

  async function render(autoFocus = false): Promise<void> {
    await TestBed.configureTestingModule({
      imports: [GlobalSearchComponent],
      providers: [
        provideRouter([{ path: '**', component: StubPageComponent }]),
        { provide: APP_CONFIG, useValue: TEST_CONFIG },
        { provide: LocatrixDataSource, useValue: new FakeDataSource() },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(GlobalSearchComponent);
    fixture.componentRef.setInput('autoFocus', autoFocus);
    el = fixture.nativeElement as HTMLElement;
    document.body.append(el);
    await fixture.whenStable();
  }

  afterEach(() => {
    fixture?.destroy();
    el?.remove();
  });

  const button = () => el.querySelector<HTMLButtonElement>('button')!;
  const paletteInput = () => document.getElementById('lx-palette-input');

  /** Waits until the palette's field has the focus (its code loads with `import()`). */
  async function opened(): Promise<HTMLElement> {
    await vi.waitFor(() => {
      TestBed.tick();
      expect(document.activeElement).toBe(paletteInput());
    });
    return paletteInput()!;
  }

  /** A key press (`keyCode` for Escape: the CDK dialog reads it). */
  function press(target: EventTarget, key: string, init: KeyboardEventInit = {}): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    return event;
  }

  it('is a button drawn like a field, named like the palette, with its keys', async () => {
    await render();
    expect(button().id).toBe('lx-search-trigger');
    expect(button().getAttribute('aria-label')).toBe('Search places, data and pages');
    expect(button().getAttribute('aria-haspopup')).toBe('dialog');
    expect(button().getAttribute('aria-expanded')).toBe('false');
    expect(button().getAttribute('aria-keyshortcuts')).toMatch(/^\/ (Control|Meta)\+K$/);
    // The visible text is the name; the key hints are drawn from data-key, never text an audit compares with it.
    expect(button().textContent?.trim()).toBe('Search places, data and pages');
    const keys = [...button().querySelectorAll('kbd')].map((k) => k.getAttribute('data-key'));
    expect(keys[0]).toBe('/');
    expect(keys[1]).toMatch(/^(⌘K|Ctrl\+K)$/);
  });

  it('opens the palette in a modal dialog; Escape closes it and gives the focus back', async () => {
    await render();
    button().focus();
    button().click();
    const field = await opened();
    const dialog = field.closest('[role="dialog"]')!;
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-label')).toBe('Search places, data and pages');
    expect(button().getAttribute('aria-expanded')).toBe('true');

    press(field, 'Escape', { keyCode: 27 });
    await vi.waitFor(() => {
      TestBed.tick();
      expect(paletteInput()).toBeNull();
      expect(document.activeElement).toBe(button());
    });
    expect(button().getAttribute('aria-expanded')).toBe('false');
  });

  it('opens with / outside text fields and with Ctrl+K anywhere, but not with Ctrl+/', async () => {
    await render();
    const other = document.createElement('input');
    document.body.append(other);
    other.focus();
    expect(press(other, '/').defaultPrevented).toBe(false);
    expect(press(document.body, '/', { ctrlKey: true }).defaultPrevented).toBe(false);
    expect(paletteInput()).toBeNull();

    const event = press(other, 'k', { ctrlKey: true });
    expect(event.defaultPrevented).toBe(true);
    const field = await opened();
    // Again inside the open palette: kept from the browser, nothing else.
    expect(press(field, 'k', { ctrlKey: true }).defaultPrevented).toBe(true);
    press(field, 'Escape', { keyCode: 27 });
    await vi.waitFor(() => {
      TestBed.tick();
      expect(document.activeElement).toBe(other);
    });

    other.blur();
    expect(press(document.body, '/').defaultPrevented).toBe(true);
    await opened();
    other.remove();
  });

  it('leaves the keys to a page that took them first (God’s Eye’s command box)', async () => {
    await render();
    const take = (event: KeyboardEvent) => event.preventDefault();
    document.addEventListener('keydown', take);
    press(document.body, 'k', { metaKey: true });
    press(document.body, '/');
    document.removeEventListener('keydown', take);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(paletteInput()).toBeNull();
  });

  it('opens at once when the shell asked for it before the search had loaded', async () => {
    await render(true);
    await opened();
  });
});

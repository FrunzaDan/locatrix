import { TestBed } from '@angular/core/testing';
import { NEVER, throwError } from 'rxjs';
import { LocatrixDataSource } from '../../../core/data/data-source.service';
import { FakeDataSource, provideFakeData } from '../../../testing/fake-data-source';
import { PlacePickerComponent } from './place-picker.component';

/** Lets the page draw without waiting for the places, which never arrive here (`whenStable()` would wait for them). */
async function draw(): Promise<void> {
  for (let i = 0; i < 3; i++) {
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve));
  }
}

async function render(source = new FakeDataSource()) {
  TestBed.configureTestingModule({
    providers: [...provideFakeData(), { provide: LocatrixDataSource, useValue: source }],
  });
  const fixture = TestBed.createComponent(PlacePickerComponent);
  fixture.componentRef.setInput('label', 'Find a place');
  fixture.componentRef.setInput('levels', ['nuts3']);
  const picked: string[] = [];
  fixture.componentInstance.picked.subscribe((id) => picked.push(id));
  await draw();
  const el = fixture.nativeElement as HTMLElement;
  const field = el.querySelector<HTMLInputElement>('input')!;
  const type = async (text: string) => {
    field.value = text;
    field.dispatchEvent(new Event('input'));
    await draw();
  };
  const enter = async (init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true, ...init });
    field.dispatchEvent(event);
    await draw();
    return event;
  };
  const status = () => el.querySelector('[aria-live]')!.textContent!.trim();
  return { el, field, type, enter, status, picked };
}

describe('PlacePickerComponent', () => {
  it('takes the first result with Enter, and nothing when there is none', async () => {
    const { field, type, enter, picked } = await render();
    await enter();
    await type('zzz');
    expect((await enter()).defaultPrevented).toBe(false);
    expect(picked).toEqual([]);
    await type('north');
    // An input method still composing the word uses Enter itself.
    await enter({ isComposing: true });
    expect(picked).toEqual([]);
    expect((await enter()).defaultPrevented).toBe(true);
    expect(picked).toEqual(['XX1']);
    expect(field.value).toBe('');
  });

  it('says that no place matches only once the places are here', async () => {
    const waiting = new FakeDataSource();
    waiting.geography = () => NEVER;
    const { el, type, status } = await render(waiting);
    expect(status()).toBe('');
    await type('north');
    expect(status()).toBe('Loading the places…');
    expect(el.textContent).not.toContain('No place matches');
  });

  it('says that the places could not be loaded, instead of blaming the spelling', async () => {
    const broken = new FakeDataSource();
    broken.geography = () => throwError(() => new Error('offline'));
    const { el, type, status } = await render(broken);
    expect(status()).toContain('The list of places could not be loaded.');
    await type('north');
    expect(status()).toContain('The list of places could not be loaded.');
    expect(el.textContent).not.toContain('No place matches');
  });
});

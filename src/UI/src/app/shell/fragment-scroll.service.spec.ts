import { TestBed } from '@angular/core/testing';
import { FLASH_CLASS, FragmentScrollService, whenElement } from './fragment-scroll.service';

describe('whenElement', () => {
  afterEach(() => (document.body.innerHTML = ''));

  it('resolves at once for an element that exists', async () => {
    document.body.innerHTML = '<p id="a"></p>';
    expect(await whenElement(document, 'a', 100).promise).toBe(document.getElementById('a'));
  });

  it('waits for an element that is rendered later', async () => {
    const wait = whenElement(document, 'late', 2000);
    setTimeout(() => document.body.insertAdjacentHTML('beforeend', '<p id="late"></p>'), 10);
    expect(await wait.promise).toBe(document.getElementById('late'));
  });

  it('gives up after the timeout and when cancelled', async () => {
    expect(await whenElement(document, 'none', 20).promise).toBeNull();
    const wait = whenElement(document, 'none', 5000);
    wait.cancel();
    expect(await wait.promise).toBeNull();
  });
});

describe('FragmentScrollService', () => {
  afterEach(() => (document.body.innerHTML = ''));

  it('scrolls to, focuses and flashes the target', async () => {
    document.body.innerHTML = '<section id="source-x">Source</section>';
    const el = document.getElementById('source-x')!;
    const scroll = vi.fn();
    el.scrollIntoView = scroll;
    const found = await TestBed.inject(FragmentScrollService).scrollTo('source-x');
    expect(found).toBe(true);
    expect(scroll).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(el);
    expect(el.getAttribute('tabindex')).toBe('-1');
    expect(el.classList.contains(FLASH_CLASS)).toBe(true);
  });

  it('reports a target that never renders', async () => {
    vi.useFakeTimers();
    const result = TestBed.inject(FragmentScrollService).scrollTo('missing');
    await vi.advanceTimersByTimeAsync(5100);
    expect(await result).toBe(false);
    vi.useRealTimers();
  });
});

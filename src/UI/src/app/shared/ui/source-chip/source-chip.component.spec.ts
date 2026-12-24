import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SourceInfo } from '../../../interfaces/catalog';
import { SourceChipComponent } from './source-chip.component';

const source = (id: string, name: string): SourceInfo => ({
  id,
  name,
  publisher: `${name} publisher`,
  url: `https://example.org/${id}`,
  licence: {
    id: 'cc-by-4.0',
    name: 'CC BY 4.0',
    url: 'https://example.org/licence',
    commercialUse: 'allowed',
  },
  attribution: `Source: ${name}`,
});

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SourceChipComponent],
  template: `<lx-source-chip
    [sources]="sources()"
    [datasetId]="datasetId()"
    [indicatorId]="indicatorId()"
    [compact]="compact()"
  />`,
})
class HostComponent {
  readonly sources = signal<readonly SourceInfo[]>([source('a', 'Alpha'), source('b', 'Beta')]);
  readonly datasetId = signal<string | null>('xx-pop');
  readonly indicatorId = signal<string | null>('total');
  readonly compact = signal(false);
}

describe('SourceChipComponent', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideRouter([])] }));

  async function render() {
    const fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    return { fixture, element, links: () => [...element.querySelectorAll('a')] };
  }

  it('names each source with a link to its About entry, then the dataset page', async () => {
    const { element, links } = await render();
    expect(element.textContent?.replace(/\s+/g, ' ').trim()).toBe('Source: Alpha, Beta · Dataset');
    expect(links().map((a) => a.getAttribute('href'))).toEqual([
      '/about#source-a',
      '/about#source-b',
      '/datasets/xx-pop#indicator-total',
    ]);
  });

  it('shows only the dataset link without sources, and nothing without either', async () => {
    const { fixture, element, links } = await render();
    fixture.componentInstance.sources.set([]);
    await fixture.whenStable();
    expect(links().map((a) => a.textContent?.trim())).toEqual(['Dataset']);
    fixture.componentInstance.datasetId.set(null);
    await fixture.whenStable();
    expect(element.textContent?.trim()).toBe('');
  });

  const more = (element: HTMLElement) => element.querySelector<HTMLButtonElement>('button.more')!;
  const words = (element: Element) => element.textContent?.replace(/\s+/g, ' ').trim();

  it('names only the first source when compact; "+1" opens the other in place', async () => {
    const { fixture, element, links } = await render();
    fixture.componentInstance.compact.set(true);
    await fixture.whenStable();
    expect(links().map((a) => a.getAttribute('href'))).toEqual([
      '/about#source-a',
      '/datasets/xx-pop#indicator-total',
    ]);
    expect(element.querySelector('lx-source-chip')?.classList).toContain('compact');
    expect(words(more(element))).toBe('+1and 1 more source');
    // The word "Source:" stays for screen readers.
    expect(element.querySelector('.label')?.classList).toContain('lx-visually-hidden');
    more(element).click();
    await fixture.whenStable();
    expect(links().map((a) => a.textContent?.trim())).toEqual(['Alpha', 'Beta', 'Dataset']);
  });

  it('folds three or more sources behind their count, and folds them again for other sources', async () => {
    const { fixture, element, links } = await render();
    const three = [source('a', 'Alpha'), source('b', 'Beta'), source('c', 'Gamma')];
    fixture.componentInstance.sources.set(three);
    await fixture.whenStable();
    expect(words(more(element))).toBe('Sources (3)');
    expect(more(element).getAttribute('aria-expanded')).toBe('false');
    expect(links().map((a) => a.textContent?.trim())).toEqual(['Dataset']);
    // Paper cannot be opened: the names are there for print.
    expect(words(element.querySelector('.printed')!)).toBe('Alpha, Beta, Gamma');

    more(element).click();
    await fixture.whenStable();
    expect(more(element).getAttribute('aria-expanded')).toBe('true');
    expect(links().map((a) => a.getAttribute('href'))).toEqual([
      '/about#source-a',
      '/about#source-b',
      '/about#source-c',
      '/datasets/xx-pop#indicator-total',
    ]);
    expect(element.querySelector('.printed')).toBeNull();

    // The same sources in a new list keep it open.
    fixture.componentInstance.sources.set([...three]);
    await fixture.whenStable();
    expect(more(element).getAttribute('aria-expanded')).toBe('true');
    fixture.componentInstance.sources.set([...three, source('d', 'Delta')]);
    await fixture.whenStable();
    expect(more(element).getAttribute('aria-expanded')).toBe('false');
  });

  it('does not pass its click on to the row or tile it sits in', async () => {
    const { fixture, element } = await render();
    fixture.componentInstance.compact.set(true);
    await fixture.whenStable();
    const outer = vi.fn();
    element.addEventListener('click', outer);
    more(element).click();
    expect(outer).not.toHaveBeenCalled();
  });

  it('has nothing more to say when compact with one source', async () => {
    const { fixture, element } = await render();
    fixture.componentInstance.sources.set([source('a', 'Alpha')]);
    fixture.componentInstance.compact.set(true);
    await fixture.whenStable();
    expect(element.querySelector('.more')).toBeNull();
  });
});

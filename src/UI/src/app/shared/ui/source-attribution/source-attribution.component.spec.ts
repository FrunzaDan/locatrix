import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { SourceInfo } from '../../../interfaces/catalog';
import { TEST_CONFIG } from '../../../testing/fake-data-source';
import { SourceAttributionComponent } from './source-attribution.component';

const source = (id: string, extra: Partial<SourceInfo> = {}): SourceInfo => ({
  id,
  name: id,
  publisher: `${id} publisher`,
  url: `https://example.org/${id}`,
  licence: {
    id: 'cc-by-4.0',
    name: 'CC BY 4.0',
    url: 'https://example.org/l',
    commercialUse: 'allowed',
  },
  attribution: `Source: ${id}`,
  ...extra,
});

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SourceAttributionComponent],
  template: `<lx-source-attribution [sources]="sources()" />`,
})
class HostComponent {
  readonly sources = signal<readonly SourceInfo[]>([]);
}

describe('SourceAttributionComponent', () => {
  beforeEach(() =>
    TestBed.configureTestingModule({ providers: [{ provide: APP_CONFIG, useValue: TEST_CONFIG }] }),
  );

  async function render(sources: readonly SourceInfo[]) {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.sources.set(sources);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it("puts each publisher's icon, never its wide logo, before the credit and licence", async () => {
    const element = await render([
      source('a', { icon: 'logos/a.ico', logo: 'logos/a.png' }),
      source('b', { logo: 'logos/b.png' }),
    ]);
    const lines = [...element.querySelectorAll('lx-source-attribution > span')];
    expect(lines.map((l) => l.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      'Source: a · CC BY 4.0 (opens in a new tab)',
      'Source: b · CC BY 4.0 (opens in a new tab)',
    ]);
    const icon = lines[0].querySelector('img');
    expect(icon?.getAttribute('src')).toBe('data/logos/a.ico');
    expect(icon?.getAttribute('alt')).toBe('');
    // A source with a logo but no icon draws nothing: a logo at 16 px would be unreadable.
    expect(lines[1].querySelector('img')).toBeNull();
    expect(lines[1].querySelector('a')?.getAttribute('href')).toBe('https://example.org/l');
  });
});

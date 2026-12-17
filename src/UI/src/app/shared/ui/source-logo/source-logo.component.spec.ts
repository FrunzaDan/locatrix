import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { SourceInfo } from '../../../interfaces/catalog';
import { TEST_CONFIG } from '../../../testing/fake-data-source';
import { SourceLogoComponent } from './source-logo.component';

const base: SourceInfo = {
  id: 'a',
  name: 'Alpha',
  publisher: 'Alpha publisher',
  url: 'https://example.org/a',
  licence: {
    id: 'cc-by-4.0',
    name: 'CC BY 4.0',
    url: 'https://example.org/l',
    commercialUse: 'allowed',
  },
  attribution: 'Source: Alpha',
};

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SourceLogoComponent],
  template: `<lx-source-logo [source]="source()" [kind]="kind()" />`,
})
class HostComponent {
  readonly source = signal<SourceInfo>(base);
  readonly kind = signal<'logo' | 'icon'>('logo');
}

describe('SourceLogoComponent', () => {
  beforeEach(() =>
    TestBed.configureTestingModule({ providers: [{ provide: APP_CONFIG, useValue: TEST_CONFIG }] }),
  );

  async function render(source: SourceInfo, kind: 'logo' | 'icon' = 'logo') {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.source.set(source);
    fixture.componentInstance.kind.set(kind);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    return { fixture, img: () => element.querySelector('img') };
  }

  it('draws the logo from the data folder, as decoration', async () => {
    const { img } = await render({ ...base, logo: 'logos/1.png', icon: 'logos/2.ico' });
    expect(img()?.getAttribute('src')).toBe('data/logos/1.png');
    expect(img()?.getAttribute('alt')).toBe('');
    expect(img()?.classList.contains('light')).toBe(false);
  });

  it('falls back to the icon, and shows only the icon when asked', async () => {
    expect((await render({ ...base, icon: 'logos/2.ico' })).img()?.getAttribute('src')).toBe(
      'data/logos/2.ico',
    );
    expect(
      (await render({ ...base, logo: 'logos/1.png', icon: 'logos/2.ico' }, 'icon'))
        .img()
        ?.getAttribute('src'),
    ).toBe('data/logos/2.ico');
  });

  it('marks a light logo for its dark plate, but not the icon shown for it', async () => {
    const light = { ...base, logo: 'logos/1.png', icon: 'logos/2.ico', logoLight: true };
    expect((await render(light)).img()?.classList.contains('light')).toBe(true);
    expect((await render(light, 'icon')).img()?.classList.contains('light')).toBe(false);
  });

  it('gives way to the icon when the logo fails to load, and draws nothing when all fail', async () => {
    expect((await render(base)).img()).toBeNull();
    const { fixture, img } = await render({
      ...base,
      logo: 'logos/gone.png',
      icon: 'logos/gone.ico',
    });
    img()?.dispatchEvent(new Event('error'));
    await fixture.whenStable();
    expect(img()?.getAttribute('src')).toBe('data/logos/gone.ico');
    img()?.dispatchEvent(new Event('error'));
    await fixture.whenStable();
    expect(img()).toBeNull();
  });
});

import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { APP_CONFIG } from '../../../core/config/app-config.constants';
import { SourceInfo } from '../../../interfaces/catalog';

/**
 * A source's publisher logo or icon, next to its name (ADR-0085): it only marks whose the source is, so it is
 * decorative (empty alt) and the name beside it stays the text. `logo` shows the logo, or else the icon; `icon` only
 * the icon (16 px). A logo drawn light on transparency
 * (`logoLight`) gets a thin dark contour on light pages and none on dark ones. Nothing is drawn when the source has
 * no image or none of its files loads (a logo that fails gives way to the icon).
 */
@Component({
  selector: 'lx-source-logo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (image(); as i) {
    <img
      [src]="i.src"
      [class.light]="i.light"
      alt=""
      loading="lazy"
      decoding="async"
      (error)="failed.set([...failed(), i.src])"
    />
  }`,
  styleUrl: './source-logo.component.scss',
  host: { '[class.icon]': "kind() === 'icon'" },
})
export class SourceLogoComponent {
  readonly source = input.required<SourceInfo>();
  /** `logo` (the default): the logo, or else the icon. `icon`: only the small square icon. */
  readonly kind = input<'logo' | 'icon'>('logo');

  private readonly baseUrl = inject(APP_CONFIG).dataBaseUrl.replace(/\/$/, '');
  /** Files that failed to load: the next one is tried. */
  protected readonly failed = signal<readonly string[]>([]);

  protected readonly image = computed(() => {
    const s = this.source();
    const images = [
      ...(this.kind() === 'logo' && s.logo ? [{ path: s.logo, light: s.logoLight === true }] : []),
      ...(s.icon ? [{ path: s.icon, light: false }] : []),
    ].map((i) => ({ src: `${this.baseUrl}/${i.path}`, light: i.light }));
    return images.find((i) => !this.failed().includes(i.src)) ?? null;
  });
}

import { Directive, inject, input } from '@angular/core';
import { ColorTheme } from '../../../core/theme/palette';
import { COLOR_THEME } from '../../../core/theme/theme.service';

/**
 * Draws what is inside in one theme, whatever the page's: the `light-dark()` tokens follow the element's own
 * `color-scheme`, and components that draw colours themselves read this `COLOR_THEME`. So a sample stands in light and
 * in dark side by side.
 */
@Directive({
  selector: '[lxSampleTheme]',
  providers: [
    { provide: COLOR_THEME, useFactory: () => inject(SampleThemeDirective, { self: true }).theme },
  ],
  host: {
    '[style.color-scheme]': 'theme()',
    '[attr.data-sample-theme]': 'theme()',
  },
})
export class SampleThemeDirective {
  readonly theme = input.required<ColorTheme>({ alias: 'lxSampleTheme' });
}

/** The two themes in the order the samples stand. */
export const SAMPLE_THEMES: readonly ColorTheme[] = ['light', 'dark'];

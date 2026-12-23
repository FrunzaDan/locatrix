import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { formatNumber } from '../../../core/i18n/format';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { ColorTheme, themedColor } from '../../../core/theme/palette';
import { bivariateColors, bivariateColorText } from '../../../shared/analytics/bivariate';
import {
  categoryScale,
  ColorScale,
  quantileScale,
  ReferenceSense,
  referenceScale,
  sensitiveScale,
} from '../../../shared/colour/color-scale';
import { BivariateLegendComponent } from '../../../shared/map/bivariate-legend/bivariate-legend.component';
import { HeadingKeyComponent } from '../../../shared/map/heading-key/heading-key.component';
import { KindLegendComponent } from '../../../shared/map/kind-legend/kind-legend.component';
import { MapLegendComponent } from '../../../shared/map/map-legend/map-legend.component';
import {
  SwatchEntry,
  SwatchLegendComponent,
} from '../../../shared/map/swatch-legend/swatch-legend.component';
import { themeName } from './gallery-text';
import { overlayRows } from './icon-gallery';
import { SAMPLE_THEMES, SampleThemeDirective } from './sample-theme.directive';

/** The example scale: the steps 1 to 20 of a ruler, no statistic. */
const STEPS = Array.from({ length: 20 }, (_, i) => i + 1);
const MIDDLE = 10;
const THIRDS: readonly (readonly [number, number])[] = [
  [1, 7],
  [8, 13],
  [14, 20],
];

function example(n: number): string {
  return $localize`:Icon gallery, an entry of an example legend@@iconGallery.legends.example:Example ${formatNumber(n)}:number:`;
}

function around(sense: ReferenceSense): ColorScale {
  return referenceScale(STEPS, {
    value: MIDDLE,
    label: $localize`:Icon gallery, what an example legend compares with, as in "Better than the middle"@@iconGallery.legends.middle:the middle`,
    heading: $localize`:Icon gallery, heading of an example legend, before the number 10@@iconGallery.legends.middleHeading:Middle of the example`,
    direction: 'higher-is-better',
    sense,
  });
}

/** Every legend of the maps, on an example scale or a layer's own kinds, in light and in dark. */
@Component({
  selector: 'lx-gallery-legends',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    BivariateLegendComponent,
    HeadingKeyComponent,
    KindLegendComponent,
    MapLegendComponent,
    SampleThemeDirective,
    SwatchLegendComponent,
  ],
  templateUrl: './gallery-legends.component.html',
  styleUrl: './gallery-legends.component.scss',
})
export class GalleryLegendsComponent {
  private readonly catalog = inject(CatalogStore);
  protected readonly themes = SAMPLE_THEMES;
  protected readonly themeName = themeName;
  protected readonly example = example;
  protected readonly number = (value: number): string => formatNumber(value);

  protected readonly scales: readonly { readonly name: string; readonly scale: ColorScale }[] = [
    {
      name: $localize`:Icon gallery, name of a legend style@@iconGallery.legends.better:Better or worse than a reference`,
      scale: around('better'),
    },
    {
      name: $localize`:Icon gallery, name of a legend style@@iconGallery.legends.above:Higher or lower, no better side`,
      scale: around('above'),
    },
    {
      name: $localize`:Icon gallery, name of a legend style; e.g. the number of deaths@@iconGallery.legends.burden:Higher or lower, a total of something bad`,
      scale: around('burden'),
    },
    {
      name: $localize`:Icon gallery, name of a legend style@@iconGallery.legends.classes:Low to high, with a gap at the source`,
      scale: {
        ...quantileScale(STEPS),
        gap: {
          ids: new Set<string>(),
          label: $localize`:Icon gallery, the entry of an example legend for places the source has no data on@@iconGallery.legends.gap:missing at the source`,
        },
      },
    },
    {
      name: $localize`:Icon gallery, name of a legend style; census identity, elections@@iconGallery.legends.sensitive:Sensitive data, neutral colours`,
      scale: sensitiveScale(STEPS),
    },
    {
      name: $localize`:Icon gallery, name of a legend style@@iconGallery.legends.categories:Categories`,
      scale: categoryScale(STEPS.slice(0, 8).map((code) => ({ code, label: example(code) }))),
    },
  ];

  protected readonly bivariate = {
    colors: bivariateColors(undefined, undefined),
    text: bivariateColorText(undefined, undefined),
    ranges: THIRDS,
    count: STEPS.length,
  };

  /** The swatch legend draws the colours it is given, so each theme gets its own. */
  protected readonly swatches: Readonly<Record<ColorTheme, readonly SwatchEntry[]>> = {
    light: swatchesIn('light'),
    dark: swatchesIn('dark'),
  };

  /** The kinds of the first layer that has several: a real legend, with its icons. */
  protected readonly kinds = computed(() => {
    const rows = overlayRows(this.catalog.overlays()).filter((r) => r.marks.length > 1);
    const row = rows.find((r) => r.marks.some((m) => m.icon)) ?? rows[0];
    return row
      ? {
          title: row.info.title,
          geometry: row.info.geometry,
          markers: row.marks.some((m) => m.icon !== null),
          kinds: row.marks.map((m) => ({
            value: m.value ?? '',
            label: m.label ?? '',
            color: m.color,
            icon: m.icon,
          })),
        }
      : null;
  });
  /** The kinds switched off in that legend: it works as on the map. */
  protected readonly hidden = signal<readonly string[]>([]);

  protected show(value: string, shown: boolean): void {
    this.hidden.update((h) => (shown ? h.filter((v) => v !== value) : [...h, value]));
  }

  protected only(value: string): void {
    this.hidden.set((this.kinds()?.kinds ?? []).map((k) => k.value).filter((v) => v !== value));
  }
}

function swatchesIn(theme: ColorTheme): readonly SwatchEntry[] {
  return quantileScale(STEPS, 4).classes.map((c, i) => ({
    color: themedColor(c.color, theme),
    label: example(i + 1),
    count: null,
  }));
}

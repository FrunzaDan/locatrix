import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { CatalogStore } from '../../../core/stores/catalog-store.service';
import { MAP_INK } from '../../../core/theme/palette';
import { FIXED_POINT_RADIUS, ICON_GROWTH } from '../../../shared/map/choropleth-map/marker-style';
import {
  MISSING_POINT_RADIUS,
  OTHER_COLOR,
  POINT_RADIUS,
} from '../../../shared/map/overlay-format';
import { BAND_STYLE } from '../../../shared/map/value-bands';
import { ScrollHintDirective } from '../../../shared/ui/scroll-hint/scroll-hint.directive';
import { themeName } from './gallery-text';
import { overlayRows } from './icon-gallery';
import { MarkerPicture, MarkerPictureComponent } from './marker-picture.component';
import { SAMPLE_THEMES, SampleThemeDirective } from './sample-theme.directive';

interface MarkerSample {
  readonly name: string;
  readonly pictures: readonly MarkerPicture[];
}

/** Example counts, from the smallest group there is to one with a long number. */
const GROUP_SIZES = [2, 25, 400, 12000] as const;
const FULL_RADIUS = FIXED_POINT_RADIUS + ICON_GROWTH;

/** Every state a marker has on the map, at its real size, in the look of the catalog's first points with an icon. */
@Component({
  selector: 'lx-gallery-markers',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MarkerPictureComponent, SampleThemeDirective, ScrollHintDirective],
  template: `
    <div
      class="table-wrap"
      lxScrollHint
      tabindex="0"
      role="group"
      aria-labelledby="gallery-markers"
    >
      <table>
        <thead>
          <tr>
            <th
              scope="col"
              i18n="Icon gallery, column of the markers' table@@iconGallery.markers.state"
            >
              Marker
            </th>
            @for (theme of themes; track theme) {
              <th scope="col">{{ themeName(theme) }}</th>
            }
          </tr>
        </thead>
        <tbody>
          @for (s of samples(); track s.name) {
            <tr>
              <th scope="row">{{ s.name }}</th>
              @for (theme of themes; track theme) {
                <td class="sample" [lxSampleTheme]="theme">
                  <div class="pictures">
                    @for (p of s.pictures; track $index) {
                      <lx-marker-picture [picture]="p" />
                    }
                  </div>
                </td>
              }
            </tr>
          }
        </tbody>
      </table>
    </div>
  `,
  styleUrl: './gallery-table.scss',
  styles: `
    .pictures {
      display: flex;
      justify-content: center;
    }
  `,
})
export class GalleryMarkersComponent {
  private readonly catalog = inject(CatalogStore);
  protected readonly themes = SAMPLE_THEMES;
  protected readonly themeName = themeName;

  /** The colour and icon the samples wear: a real layer's. */
  private readonly look = computed(() => {
    const marks = overlayRows(this.catalog.overlays())
      .filter((r) => r.info.geometry === 'point')
      .flatMap((r) => r.marks);
    const mark = marks.find((m) => m.icon) ?? marks[0];
    return { color: mark?.color ?? OTHER_COLOR, icon: mark?.icon ?? null };
  });

  protected readonly samples = computed<readonly MarkerSample[]>(() => {
    const { color, icon } = this.look();
    const dot: MarkerPicture = { kind: 'point', color, radius: FIXED_POINT_RADIUS };
    const disc: MarkerPicture = { kind: 'point', color, icon, radius: FULL_RADIUS };
    const line: MarkerPicture = { kind: 'line', color };
    return [
      {
        name: $localize`:Icon gallery, a state of a map marker@@iconGallery.markers.dot:Far out, a plain dot`,
        pictures: [dot],
      },
      {
        name: $localize`:Icon gallery, a state of a map marker@@iconGallery.markers.disc:Close in, a disc with its icon`,
        pictures: [disc],
      },
      {
        name: $localize`:Icon gallery, a state of a map marker; the smallest and the largest size, first far out, then close in@@iconGallery.markers.sized:Sized by a value, smallest and largest, far out and close in`,
        pictures: [
          ...POINT_RADIUS.map((radius) => ({ ...dot, radius })),
          ...POINT_RADIUS.map((radius) => ({ ...disc, radius: radius + ICON_GROWTH })),
        ],
      },
      {
        name: $localize`:Icon gallery, a state of a map marker; stations coloured by a limit@@iconGallery.markers.rated:Rated by a limit: good, fair, poor, no value`,
        pictures: [
          ...(['good', 'fair', 'poor'] as const).map((rating) => ({
            ...dot,
            color: BAND_STYLE[rating].color,
            radius: BAND_STYLE[rating].radius,
          })),
          { ...dot, color: OTHER_COLOR, radius: MISSING_POINT_RADIUS },
        ],
      },
      {
        name: $localize`:Icon gallery, a state of a map marker; a live feed's events@@iconGallery.markers.live:Live, a ring`,
        pictures: [
          { ...dot, outlined: true },
          { ...disc, outlined: true },
        ],
      },
      {
        name: $localize`:Icon gallery, a state of a map marker@@iconGallery.markers.selected:Selected`,
        pictures: [
          { ...dot, ring: 'selected' },
          { ...disc, ring: 'selected' },
        ],
      },
      {
        name: $localize`:Icon gallery, a state of a map marker@@iconGallery.markers.pointed:Pointed at in a list`,
        pictures: [
          { ...dot, ring: 'pointed' },
          { ...disc, ring: 'pointed' },
        ],
      },
      {
        name: $localize`:Icon gallery, a state of a map marker; a train or a bus@@iconGallery.markers.moving:Moving, with an arrow the way it heads`,
        pictures: [0, 135].map((heading) => ({ ...disc, heading })),
      },
      {
        name: $localize`:Icon gallery, a state of a map marker; the counts are examples@@iconGallery.markers.group:Several points of one kind as one (example counts)`,
        pictures: GROUP_SIZES.map((count) => ({ kind: 'group', color, count })),
      },
      {
        name: $localize`:Icon gallery, a state of a map marker; the counts are examples@@iconGallery.markers.groupMixed:Several points of different kinds as one (example counts)`,
        pictures: GROUP_SIZES.map((count) => ({ kind: 'group', color: MAP_INK.line, count })),
      },
      {
        name: $localize`:Icon gallery, a state of a line on the map@@iconGallery.markers.line:Line`,
        pictures: [line],
      },
      {
        name: $localize`:Icon gallery, a state of a line on the map@@iconGallery.markers.dashed:Dashed line`,
        pictures: [{ ...line, dashed: true }],
      },
      {
        name: $localize`:Icon gallery, a state of a line on the map@@iconGallery.markers.lineIcon:Line with an icon along it`,
        pictures: [{ ...line, icon }],
      },
    ];
  });
}

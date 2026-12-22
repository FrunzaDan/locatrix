import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
} from '@angular/core';
import { BasemapStyle } from '../../../shared/map/basemap-style';
import { ChoroplethMapComponent } from '../../../shared/map/choropleth-map/choropleth-map.component';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { ExploreMap } from '../explore-map.service';
import { ExploreSelection } from '../explore-selection.service';
import { ExploreWords } from '../explore-words.service';
import { ExploreSwipe } from './explore-swipe.service';
import { clipInset, splitAfterKey, splitAt } from './swipe-state';
import { PlaceNames } from '../../../shared/geography/place-names';

/** The width the page map's buttons take in its top right corner (pixels), with a small gap before them. */
const MAP_BUTTONS = 48;

/**
 * The swipe map's second map, over the page's map and clipped at the divider (`clip-path`), with the divider (a
 * keyboard slider, dragged by mouse or touch) and a label pill per side (ADR-0080). Its camera is linked both ways to
 * the page's map (`cameraPartner`); it exists only while comparing, so its WebGL context is freed when the comparison
 * ends. A click on either side selects the place, outlined on both.
 */
@Component({
  selector: 'lx-explore-swipe-map',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ChoroplethMapComponent, IconComponent],
  templateUrl: './swipe-map.component.html',
  styleUrl: './swipe-map.component.scss',
})
export class SwipeMapComponent {
  protected readonly swipe = inject(ExploreSwipe);
  protected readonly selection = inject(ExploreSelection);
  protected readonly layers = inject(ExploreMap);
  protected readonly words = inject(ExploreWords);
  private readonly placeNames = inject(PlaceNames);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** The page's map, whose camera this one shares. */
  readonly partner = input<ChoroplethMapComponent | null>(null);
  readonly basemapStyle = input<BasemapStyle | undefined>(undefined);

  protected readonly clip = computed(() => clipInset(this.swipe.split()));
  /** The left pill ends before the divider. */
  protected readonly leftPillRoom = computed(() => `calc(${this.swipe.split()}% - 24px)`);
  /** The right pill ends before the map's buttons (their 10 px margin and up to 32 px, `MAP_BUTTONS`) with a gap. */
  protected readonly rightPillRoom = computed(
    () => `calc(${100 - this.swipe.split()}% - ${12 + MAP_BUTTONS}px)`,
  );
  /** The divider's value for screen readers: a whole percent. */
  protected readonly percent = computed(() => Math.round(this.swipe.split()));
  protected readonly valueText = computed(() => {
    const percent = this.percent();
    const left = this.swipe.leftLabel();
    const right = this.swipe.rightLabel();
    return $localize`:What a screen reader says for the divider between the two maps; percent is how far from the left edge it stands@@exploreSwipe.divider.valueText:${percent}:percent: %: ${left}:left: on the left, ${right}:right: on the right`;
  });

  protected readonly placeName = (id: string): string | undefined => this.placeNames.known(id);

  private dragging = false;

  protected onPointerDown(event: PointerEvent): void {
    if (event.pointerType === 'mouse' && event.button !== 0) {
      return;
    }
    event.preventDefault();
    (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
    this.dragging = true;
    this.follow(event);
  }

  protected onPointerMove(event: PointerEvent): void {
    if (this.dragging) {
      this.follow(event);
    }
  }

  protected onPointerUp(event: PointerEvent): void {
    if (!this.dragging) {
      return;
    }
    this.dragging = false;
    (event.currentTarget as HTMLElement).releasePointerCapture?.(event.pointerId);
    this.swipe.settle();
  }

  /** The slider's keys (arrows, Page Up/Down, Home, End); the divider jumps, never glides. */
  protected onKey(event: KeyboardEvent): void {
    const next = splitAfterKey(event.key, this.swipe.split());
    if (next === null) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    this.swipe.settle(next);
  }

  private follow(event: PointerEvent): void {
    const box = this.host.nativeElement.getBoundingClientRect();
    this.swipe.moveSplit(splitAt(event.clientX, box.left, box.width));
  }
}

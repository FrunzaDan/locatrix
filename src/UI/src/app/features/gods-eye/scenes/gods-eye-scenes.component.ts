import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButton } from '@angular/material/button';
import { SceneInfo } from '../../../interfaces/catalog';
import { sceneScatterQuery } from './scene-url';
import { sceneIcons } from '../../../shared/map/map-motion';
import { IconComponent } from '../../../shared/ui/icon/icon.component';

/**
 * God's Eye scenes (ADR-0043), at the top of the layer panel: one card per scene of the catalog (a button: title and
 * question), and while a scene is open its banner, "Scene: title · question · Leave scene", with what to look for and
 * the caveats on expand and "Open as a scatter" (Analytics → Correlation). The page sets the map; this only asks.
 */
@Component({
  selector: 'lx-gods-eye-scenes',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, MatButton, IconComponent],
  templateUrl: './gods-eye-scenes.component.html',
  styleUrl: './gods-eye-scenes.component.scss',
})
export class GodsEyeScenesComponent {
  /** The catalog's scenes of the country, in their order. */
  readonly scenes = input.required<readonly SceneInfo[]>();
  /** The scene open (its banner), or null. */
  readonly active = input<SceneInfo | null>(null);
  /** Dataset id → catalog category, for each card's pictures (UX wave 2); empty = the fallback picture. */
  readonly categories = input<ReadonlyMap<string, string>>(new Map());
  readonly opened = output<SceneInfo>();
  readonly left = output<void>();

  private readonly injector = inject(Injector);
  private readonly cards = viewChildren<ElementRef<HTMLButtonElement>>('card');
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');

  /** Whether the banner shows what to look for and the caveats. */
  protected readonly expanded = signal(false);
  /** Each card's category pictures, by scene id. */
  protected readonly icons = computed(
    () => new Map(this.scenes().map((s) => [s.id, sceneIcons(s, this.categories())])),
  );
  protected readonly scatterQuery = computed(() => {
    const scatter = this.active()?.scatter;
    return scatter ? sceneScatterQuery(scatter) : null;
  });

  protected open(scene: SceneInfo): void {
    this.expanded.set(false);
    this.opened.emit(scene);
  }

  protected leave(): void {
    const index = this.scenes().findIndex((s) => s.id === this.active()?.id);
    this.expanded.set(false);
    this.left.emit();
    // The banner with the button pressed goes: focus moves to the card of the scene left (which opened it), else to
    // the heading of the scenes, never to the top of the page (WCAG 2.4.3).
    afterNextRender(() => (this.cards()[index] ?? this.heading())?.nativeElement.focus(), {
      injector: this.injector,
    });
  }
}

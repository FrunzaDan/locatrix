import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButton } from '@angular/material/button';
import { SceneInfo } from '../../interfaces/catalog';
import { sceneScatterQuery } from '../../utils/scene-url';
import { IconComponent } from '../icon/icon.component';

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
  readonly opened = output<SceneInfo>();
  readonly left = output<void>();

  /** Whether the banner shows what to look for and the caveats. */
  protected readonly expanded = signal(false);
  protected readonly scatterQuery = computed(() => {
    const scatter = this.active()?.scatter;
    return scatter ? sceneScatterQuery(scatter) : null;
  });

  protected open(scene: SceneInfo): void {
    this.expanded.set(false);
    this.opened.emit(scene);
  }

  protected leave(): void {
    this.expanded.set(false);
    this.left.emit();
  }
}

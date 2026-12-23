import { ChangeDetectionStrategy, Component, computed, inject, output } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { formatNumber } from '../../../core/i18n/format';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { GodsEyeStories } from './gods-eye-stories.service';

/**
 * The step of the open story (ADR-0112): its place in the story, the author's caption in quotation marks with whose words
 * they are, and the buttons back, on and out. Plain, without a scene's accent, so it is never taken for a curated one.
 * Nothing without a story. In the layer panel, or over the map while that is closed.
 */
@Component({
  selector: 'lx-gods-eye-story-banner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, MatButton],
  templateUrl: './gods-eye-story-banner.component.html',
  styleUrl: './gods-eye-story-banner.component.scss',
})
export class GodsEyeStoryBannerComponent {
  protected readonly stories = inject(GodsEyeStories);
  /** The story was left by the button here, which goes with it: focus needs another place. */
  readonly left = output<void>();

  protected readonly first = computed(() => this.stories.index() === 0);
  protected readonly last = computed(
    () => this.stories.index() === this.stories.views().length - 1,
  );
  protected readonly step = computed(() => formatNumber(this.stories.index() + 1));
  protected readonly count = computed(() => formatNumber(this.stories.views().length));

  protected go(step: -1 | 0 | 1): void {
    void this.stories.go(this.stories.index() + step);
  }

  protected leave(): void {
    void this.stories.leave();
    this.left.emit();
  }
}

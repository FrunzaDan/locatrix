import { Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { ShellComponent } from './components/shell/shell.component';

/** Whether a URL (relative to the base href) is an embedded view, `/embed/…`, shown without the shell. */
export function isEmbedUrl(url: string): boolean {
  return /^\/?embed(\/|\?|#|$)/.test(url);
}

/**
 * The root: every page inside the shell (navigation, search, language switch), except the embedded views
 * (`/embed/map`, wave 11), which other sites frame and which show no chrome.
 */
@Component({
  selector: 'lx-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, ShellComponent],
  templateUrl: './app.html',
})
export class App {
  private readonly router = inject(Router);
  protected readonly embedded = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => isEmbedUrl(e.urlAfterRedirects)),
    ),
    { initialValue: isEmbedUrl(inject(Location).path()) },
  );
}

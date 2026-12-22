import { inject, Injectable } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { pathOf } from './page-scroll.service';

/**
 * The browser tab's title from the routes. Pages about one thing (a place, a dataset, a category) replace it with that
 * thing's name once they know it; a change of the query or fragment only (a tab, a filter) keeps that name, where the
 * router's own strategy would write the route's general title ("Dataset") over it.
 */
@Injectable({ providedIn: 'root' })
export class PageTitleStrategy extends TitleStrategy {
  private readonly title = inject(Title);
  private path: string | null = null;

  override updateTitle(snapshot: RouterStateSnapshot): void {
    const path = pathOf(snapshot.url);
    if (path === this.path) {
      return;
    }
    this.path = path;
    const title = this.buildTitle(snapshot);
    if (title !== undefined) {
      this.title.setTitle(title);
    }
  }
}

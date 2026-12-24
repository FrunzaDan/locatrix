import { Injectable, signal } from '@angular/core';

/**
 * The categories opened whole on places' Stands out tabs, kept while the site is open: Back from a page a row led to
 * finds the list as long as it was, so the reader returns to that row (ADR-0099, ADR-0126).
 */
@Injectable({ providedIn: 'root' })
export class OpenedStandOuts {
  private readonly opened = signal<ReadonlySet<string>>(new Set());

  has(key: string): boolean {
    return this.opened().has(key);
  }

  open(key: string): void {
    this.opened.update((set) => new Set([...set, key]));
  }
}

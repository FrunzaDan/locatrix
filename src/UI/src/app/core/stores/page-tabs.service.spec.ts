import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PageTab, PageTabsService } from './page-tabs.service';

const tab = (id: string): PageTab => ({ id, label: id, link: { commands: ['/x'] } });

@Component({ template: '' })
class PageWithTabs {
  readonly tabs = signal<readonly PageTab[]>([tab('a'), tab('b')]);
  constructor() {
    TestBed.inject(PageTabsService).provide(this.tabs);
  }
}

describe('PageTabsService', () => {
  it('offers the tabs of the page shown, and none after it is destroyed', () => {
    const service = TestBed.inject(PageTabsService);
    expect(service.tabs()).toEqual([]);
    const fixture = TestBed.createComponent(PageWithTabs);
    expect(service.tabs().map((t) => t.id)).toEqual(['a', 'b']);
    fixture.componentInstance.tabs.set([tab('c')]);
    expect(service.tabs().map((t) => t.id)).toEqual(['c']);
    fixture.destroy();
    expect(service.tabs()).toEqual([]);
  });
});

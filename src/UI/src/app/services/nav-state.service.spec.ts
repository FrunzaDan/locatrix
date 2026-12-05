import { TestBed } from '@angular/core/testing';
import { isNavMode, NAV_STORAGE_KEY, NavStateService } from './nav-state.service';

describe('NavStateService', () => {
  beforeEach(() => localStorage.removeItem(NAV_STORAGE_KEY));
  afterEach(() => localStorage.removeItem(NAV_STORAGE_KEY));

  it('starts full, toggles to the rail and remembers the choice', () => {
    const nav = TestBed.inject(NavStateService);
    expect(nav.mode()).toBe('full');
    expect(nav.railed()).toBe(false);
    nav.toggle();
    expect(nav.railed()).toBe(true);
    expect(localStorage.getItem(NAV_STORAGE_KEY)).toBe('rail');
    nav.toggle();
    expect(localStorage.getItem(NAV_STORAGE_KEY)).toBe('full');
  });

  it('reads a stored rail on start and ignores anything else', () => {
    localStorage.setItem(NAV_STORAGE_KEY, 'rail');
    expect(TestBed.inject(NavStateService).railed()).toBe(true);
    TestBed.resetTestingModule();
    localStorage.setItem(NAV_STORAGE_KEY, 'huge');
    expect(TestBed.inject(NavStateService).mode()).toBe('full');
  });

  it('knows its modes', () => {
    expect(isNavMode('rail')).toBe(true);
    expect(isNavMode('x')).toBe(false);
  });
});

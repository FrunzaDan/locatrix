import { TestBed } from '@angular/core/testing';
import {
  cleanViewName,
  decodeViews,
  encodeViews,
  parseSavedViews,
  SAVED_VIEWS_KEY,
  SAVED_VIEWS_LIMIT,
  SAVED_VIEWS_STORAGE,
  savedViewPage,
  SavedViewsService,
} from './saved-views.service';

class FakeStorage implements Storage {
  data = new Map<string, string>();
  refuse = false;
  get length(): number {
    return this.data.size;
  }
  clear(): void {
    this.data.clear();
  }
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  key(index: number): string | null {
    return [...this.data.keys()][index] ?? null;
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
  setItem(key: string, value: string): void {
    if (this.refuse) {
      throw new DOMException('full', 'QuotaExceededError');
    }
    this.data.set(key, value);
  }
}

function service(storage: Storage | null) {
  TestBed.configureTestingModule({
    providers: [{ provide: SAVED_VIEWS_STORAGE, useValue: storage }],
  });
  return TestBed.inject(SavedViewsService);
}

const names = (s: SavedViewsService) => s.views().map((v) => v.name);

describe('savedViewPage', () => {
  it('accepts only addresses of Explore, Analytics and Find places', () => {
    expect(savedViewPage('/explore?dataset=a')).toBe('explore');
    expect(savedViewPage('/analytics')).toBe('analytics');
    expect(savedViewPage('/find#x')).toBe('find');
    expect(savedViewPage('/places/RO1')).toBeNull();
    expect(savedViewPage('//evil.example/explore')).toBeNull();
    expect(savedViewPage('https://evil.example/explore')).toBeNull();
    expect(savedViewPage('javascript:alert(1)')).toBeNull();
    expect(savedViewPage('/explorer')).toBeNull();
  });
});

describe('cleanViewName', () => {
  it('squeezes spaces and cuts long names', () => {
    expect(cleanViewName('  Population,   2024 ')).toBe('Population, 2024');
    expect(cleanViewName('x'.repeat(200)).length).toBe(80);
    expect(cleanViewName('   ')).toBe('');
  });
});

describe('encodeViews and decodeViews', () => {
  it('round-trip names in any script', () => {
    const views = [
      { name: 'Populație, județe', url: '/explore?dataset=pop&period=2024' },
      { name: 'Gaps', url: '/analytics?tab=gaps' },
    ];
    const param = encodeViews(views);
    expect(param).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeViews(param)).toEqual(views);
  });

  it('drops unreadable data, unnamed views and addresses of other pages or sites', () => {
    expect(decodeViews('not base64 !')).toEqual([]);
    expect(decodeViews(null)).toEqual([]);
    const param = encodeViews([
      { name: 'ok', url: '/find?level=nuts3' },
      { name: ' ', url: '/explore' },
      { name: 'away', url: 'https://evil.example/' },
      { name: 'place', url: '/places/RO1' },
    ]);
    expect(decodeViews(param)).toEqual([{ name: 'ok', url: '/find?level=nuts3' }]);
  });
});

describe('parseSavedViews', () => {
  it('ignores another version, bad entries and repeated ids', () => {
    expect(parseSavedViews('{"version":2,"views":[]}')).toEqual([]);
    expect(parseSavedViews('nonsense')).toEqual([]);
    const json = JSON.stringify({
      version: 1,
      views: [
        { id: 'a', name: 'A', url: '/explore', savedAt: 't' },
        { id: 'a', name: 'A again', url: '/analytics', savedAt: 't' },
        { id: 'b', name: 'B', url: 'https://evil.example/', savedAt: 't' },
        { id: 'c', name: 'C', url: '/find', savedAt: 't' },
      ],
    });
    expect(parseSavedViews(json).map((v) => v.id)).toEqual(['a', 'c']);
  });
});

describe('SavedViewsService', () => {
  it('saves in order and stores versioned JSON; the same address again renames it', () => {
    const storage = new FakeStorage();
    const s = service(storage);
    expect(s.save('Population', '/explore?dataset=pop')).toBe('saved');
    expect(s.save('Gaps', '/analytics?tab=gaps')).toBe('saved');
    expect(s.save('Population 2024', '/explore?dataset=pop')).toBe('already');
    expect(names(s)).toEqual(['Population 2024', 'Gaps']);
    const stored = JSON.parse(storage.getItem(SAVED_VIEWS_KEY)!);
    expect(stored.version).toBe(1);
    expect(stored.views.length).toBe(2);
  });

  it('refuses an empty name or another page, and stops at the cap', () => {
    const s = service(new FakeStorage());
    expect(s.save(' ', '/explore')).toBe('refused');
    expect(s.save('Place', '/places/RO1')).toBe('refused');
    for (let i = 0; i < SAVED_VIEWS_LIMIT; i++) {
      expect(s.save(`V${i}`, `/explore?i=${i}`)).toBe('saved');
    }
    expect(s.save('One more', '/explore?i=x')).toBe('full');
    expect(s.views().length).toBe(SAVED_VIEWS_LIMIT);
  });

  it('moves, renames and removes', () => {
    const s = service(new FakeStorage());
    s.save('A', '/explore?a');
    s.save('B', '/explore?b');
    s.save('C', '/explore?c');
    const [a, b] = s.views();
    s.move(a.id, 1);
    expect(names(s)).toEqual(['B', 'A', 'C']);
    s.move(b.id, -1);
    expect(names(s)).toEqual(['B', 'A', 'C']);
    s.rename(a.id, '  Renamed ');
    s.remove(b.id);
    expect(names(s)).toEqual(['Renamed', 'C']);
  });

  it('adds views from a link, skipping addresses already saved', () => {
    const s = service(new FakeStorage());
    s.save('Mine', '/explore?a');
    const added = s.addMany([
      { name: 'Theirs', url: '/explore?a' },
      { name: 'New', url: '/find?level=nuts3' },
    ]);
    expect(added).toBe(1);
    expect(names(s)).toEqual(['Mine', 'New']);
  });

  it('keeps working without storage or when storage refuses, and reads what is stored', () => {
    const none = service(null);
    expect(none.save('A', '/explore')).toBe('saved');
    TestBed.resetTestingModule();
    const storage = new FakeStorage();
    storage.refuse = true;
    const full = service(storage);
    expect(full.save('A', '/explore')).toBe('saved');
    expect(names(full)).toEqual(['A']);
    TestBed.resetTestingModule();
    const kept = new FakeStorage();
    kept.setItem(
      SAVED_VIEWS_KEY,
      JSON.stringify({ version: 1, views: [{ id: 'x', name: 'X', url: '/find', savedAt: 't' }] }),
    );
    expect(names(service(kept))).toEqual(['X']);
  });
});

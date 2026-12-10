import { TestBed } from '@angular/core/testing';
import {
  dataStamp,
  MY_PLACES_KEY,
  MY_PLACES_LIMIT,
  MY_PLACES_STORAGE,
  MyPlacesService,
  parseMyPlaces,
} from './my-places.service';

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
    providers: [{ provide: MY_PLACES_STORAGE, useValue: storage }],
  });
  return TestBed.inject(MyPlacesService);
}

const ids = (s: MyPlacesService) => s.places().map((p) => p.id);

describe('MyPlacesService', () => {
  it('pins in order, keeps the stamp and the time, and stores versioned JSON', () => {
    const storage = new FakeStorage();
    const s = service(storage);
    expect(s.pin('A', '2026-01-01', new Date('2026-02-03T04:05:06Z'))).toBe('pinned');
    expect(s.pin('B', '2026-01-02')).toBe('pinned');
    expect(s.pin('A', '2026-01-05')).toBe('already');
    expect(ids(s)).toEqual(['A', 'B']);
    expect(s.places()[0]).toEqual({
      id: 'A',
      pinnedAt: '2026-02-03T04:05:06.000Z',
      seen: '2026-01-01',
    });
    const stored = JSON.parse(storage.getItem(MY_PLACES_KEY)!);
    expect(stored.version).toBe(1);
    expect(stored.places.length).toBe(2);
  });

  it('refuses a thirteenth pin and changes nothing', () => {
    const s = service(new FakeStorage());
    for (let i = 0; i < MY_PLACES_LIMIT; i++) {
      expect(s.pin(`P${i}`, '2026-01-01')).toBe('pinned');
    }
    expect(s.pin('EXTRA', '2026-01-01')).toBe('full');
    expect(s.places().length).toBe(12);
    s.unpin('P0');
    expect(s.pin('EXTRA', '2026-01-01')).toBe('pinned');
  });

  it('unpins, moves up and down within bounds, and moves to an index', () => {
    const s = service(new FakeStorage());
    ['A', 'B', 'C'].forEach((id) => s.pin(id, '2026-01-01'));
    s.move('C', -1);
    expect(ids(s)).toEqual(['A', 'C', 'B']);
    s.move('A', -1);
    expect(ids(s)).toEqual(['A', 'C', 'B']);
    s.move('B', 1);
    expect(ids(s)).toEqual(['A', 'C', 'B']);
    s.moveTo('B', 0);
    expect(ids(s)).toEqual(['B', 'A', 'C']);
    s.unpin('A');
    s.unpin('missing');
    expect(ids(s)).toEqual(['B', 'C']);
  });

  it('marks a place seen, never backwards, and ignores places not pinned', () => {
    const s = service(new FakeStorage());
    s.pin('A', '2026-01-05');
    s.markSeen('A', '2026-01-03');
    expect(s.places()[0].seen).toBe('2026-01-05');
    s.markSeen('A', '2026-02-01');
    expect(s.places()[0].seen).toBe('2026-02-01');
    s.markSeen('Z', '2026-03-01');
    expect(ids(s)).toEqual(['A']);
  });

  it('reads what an earlier visit stored', () => {
    const storage = new FakeStorage();
    storage.setItem(
      MY_PLACES_KEY,
      JSON.stringify({
        version: 1,
        places: [{ id: 'A', pinnedAt: '2026-01-01T00:00:00Z', seen: '2026-01-01' }],
      }),
    );
    expect(ids(service(storage))).toEqual(['A']);
  });

  it('ignores another version, broken JSON, bad and repeated entries, and extra pins', () => {
    expect(parseMyPlaces(JSON.stringify({ version: 2, places: [] }))).toEqual([]);
    expect(parseMyPlaces('{not json')).toEqual([]);
    expect(parseMyPlaces(null)).toEqual([]);
    const ok = { id: 'A', pinnedAt: 't', seen: '2026-01-01' };
    expect(
      parseMyPlaces(JSON.stringify({ version: 1, places: [ok, ok, { id: 3 }, null, 'x'] })).length,
    ).toBe(1);
    const many = Array.from({ length: 20 }, (_, i) => ({ ...ok, id: `P${i}` }));
    expect(parseMyPlaces(JSON.stringify({ version: 1, places: many })).length).toBe(12);
  });

  it('works without storage and when storage refuses to write (private mode)', () => {
    const none = service(null);
    expect(none.pin('A', '2026-01-01')).toBe('pinned');
    expect(ids(none)).toEqual(['A']);
    TestBed.resetTestingModule();
    const storage = new FakeStorage();
    storage.refuse = true;
    const s = service(storage);
    expect(s.pin('A', '2026-01-01')).toBe('pinned');
    expect(ids(s)).toEqual(['A']);
  });

  it('follows another tab: a storage event reloads the pins', () => {
    const storage = new FakeStorage();
    const s = service(storage);
    s.pin('A', '2026-01-01');
    storage.setItem(
      MY_PLACES_KEY,
      JSON.stringify({
        version: 1,
        places: [
          { id: 'B', pinnedAt: 't', seen: '2026-01-01' },
          { id: 'A', pinnedAt: 't', seen: '2026-01-01' },
        ],
      }),
    );
    window.dispatchEvent(new StorageEvent('storage', { key: 'other' }));
    expect(ids(s)).toEqual(['A']);
    window.dispatchEvent(new StorageEvent('storage', { key: MY_PLACES_KEY }));
    expect(ids(s)).toEqual(['B', 'A']);
    storage.clear();
    window.dispatchEvent(new StorageEvent('storage', { key: null }));
    expect(ids(s)).toEqual([]);
  });
});

describe('dataStamp', () => {
  it('is the build day of generatedAt, or null', () => {
    expect(dataStamp('2026-12-09T10:11:12Z')).toBe('2026-12-09');
    expect(dataStamp('nonsense')).toBeNull();
    expect(dataStamp(undefined)).toBeNull();
  });
});

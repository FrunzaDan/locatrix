import { Subject, throwError } from 'rxjs';
import { IdleLoader } from './idle-loader';

describe('IdleLoader', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  /** A loader whose loads are answered by hand. */
  function setup() {
    const pending = new Map<string, Subject<string>>();
    const asked: string[] = [];
    const loader = new IdleLoader<string>((key) => {
      asked.push(key);
      const subject = new Subject<string>();
      pending.set(key, subject);
      return subject;
    }, 250);
    const answer = (key: string) => {
      pending.get(key)!.next(`value of ${key}`);
      pending.get(key)!.complete();
    };
    return { loader, asked, answer };
  }

  it('loads only a key still wanted after the delay', () => {
    const { loader, asked } = setup();
    loader.want('a');
    vi.advanceTimersByTime(100);
    loader.want('b');
    vi.advanceTimersByTime(100);
    loader.want('c');
    vi.advanceTimersByTime(249);
    expect(asked).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(asked).toEqual(['c']);
    expect(loader.state('c')).toEqual({ status: 'loading' });
  });

  it('keeps one load in flight; a key wanted meanwhile loads after it, a key passed over never', () => {
    const { loader, asked, answer } = setup();
    loader.want('a');
    vi.advanceTimersByTime(250);
    loader.want('b');
    vi.advanceTimersByTime(50);
    loader.want('c');
    vi.advanceTimersByTime(300);
    expect(asked).toEqual(['a']);
    answer('a');
    expect(loader.state('a')).toEqual({ status: 'loaded', value: 'value of a' });
    expect(asked).toEqual(['a', 'c']);
    answer('c');
    // Loaded once: wanting it again loads nothing.
    loader.want('a');
    vi.advanceTimersByTime(1000);
    expect(asked).toEqual(['a', 'c']);
  });

  it('a key wanted again before the delay ends does not jump the delay after a load ends', () => {
    const { loader, asked, answer } = setup();
    loader.want('a');
    vi.advanceTimersByTime(250);
    loader.want('b');
    answer('a');
    expect(asked).toEqual(['a']);
    vi.advanceTimersByTime(250);
    expect(asked).toEqual(['a', 'b']);
  });

  it('records an error, and stops on destroy', () => {
    const loader = new IdleLoader<string>(() => throwError(() => new Error('404')), 250);
    loader.want('x');
    vi.advanceTimersByTime(250);
    expect(loader.state('x')).toEqual({ status: 'error' });

    const { loader: other, asked } = setup();
    other.want('y');
    other.destroy();
    vi.advanceTimersByTime(500);
    expect(asked).toEqual([]);
    other.want(null);
    expect(other.state('y')).toBeUndefined();
  });
});

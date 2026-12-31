import { runInSlices, SLICE_MS, Steps } from './slices';

const timers = async (n: number) => {
  for (let i = 0; i < n; i++) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
};

describe('runInSlices', () => {
  let ran = 0;
  function* steps(n: number): Steps<string> {
    for (let i = 0; i < n; i++) {
      ran++;
      yield;
    }
    return 'done';
  }
  /** Each look at the clock is a slice later: every slice runs one step. */
  const slowClock = () => {
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (now += SLICE_MS));
  };

  beforeEach(() => (ran = 0));
  afterEach(() => vi.restoreAllMocks());

  it('gives the page its turn between slices and the result at the end', async () => {
    slowClock();
    const results: string[] = [];
    runInSlices(steps(5), (r) => results.push(r));
    expect(ran).toBe(0);
    await timers(2);
    expect(ran).toBeGreaterThan(0);
    expect(ran).toBeLessThan(5);
    expect(results).toEqual([]);
    await vi.waitFor(() => expect(results).toEqual(['done']));
    expect(ran).toBe(5);
  });

  it('runs nothing more once stopped', async () => {
    slowClock();
    const results: string[] = [];
    const stop = runInSlices(steps(50), (r) => results.push(r));
    await timers(3);
    stop();
    const before = ran;
    await timers(60);
    expect(ran).toBe(before);
    expect(results).toEqual([]);
  });

  it('atOnce: a calculation of one slice is done before it returns, a longer one goes on', async () => {
    vi.spyOn(performance, 'now').mockReturnValue(0);
    const results: string[] = [];
    runInSlices(steps(5), (r) => results.push(r), true);
    expect(results).toEqual(['done']);

    slowClock();
    runInSlices(steps(5), (r) => results.push(r), true);
    expect(results).toEqual(['done']);
    await vi.waitFor(() => expect(results).toEqual(['done', 'done']));
  });
});

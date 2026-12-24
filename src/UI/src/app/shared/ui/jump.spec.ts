import { endJump, jump } from './jump';

describe('jump', () => {
  let y = 0;
  let frames: (() => void)[] = [];
  const go = vi.fn(() => (y = 1000));
  const nextFrame = () => frames.splice(0).forEach((f) => f());

  beforeEach(() => {
    y = 5000;
    frames = [];
    go.mockClear();
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((f) => frames.push(() => f(0)));
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => (frames = []));
  });
  afterEach(() => vi.restoreAllMocks());

  it('jumps again when a smooth scroll still running moved the page after it', () => {
    const jumped = jump(document, go, () => y);
    expect(y).toBe(1000);
    y += 468;
    expect(jumped.settling()).toBe(true);
    nextFrame();
    expect(y).toBe(1000);
    expect(go).toHaveBeenCalledTimes(2);
  });

  it('jumps once when nothing moves the page, and stops looking after a few frames', () => {
    const jumped = jump(document, go, () => y);
    while (frames.length > 0) {
      nextFrame();
    }
    expect(go).toHaveBeenCalledTimes(1);
    expect(jumped.settling()).toBe(false);
  });

  it('leaves the page to the reader from their first move', () => {
    const jumped = jump(document, go, () => y);
    document.dispatchEvent(new Event('wheel'));
    y += 100;
    nextFrame();
    expect(y).toBe(1100);
    expect(jumped.settling()).toBe(false);
  });

  it('does not undo a scroll of its own that something else starts', () => {
    const jumped = jump(document, go, () => y);
    endJump();
    y = 3000;
    nextFrame();
    expect(y).toBe(3000);
    expect(jumped.settling()).toBe(false);
  });

  it('gives way to the next jump', () => {
    const first = jump(document, go, () => y);
    const second = jump(
      document,
      () => (y = 200),
      () => y,
    );
    expect(first.settling()).toBe(false);
    expect(second.settling()).toBe(true);
    nextFrame();
    expect(y).toBe(200);
  });
});

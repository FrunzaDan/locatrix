import { CameraMap, linkCameras } from './map-partner';

/** A camera that fires `move` synchronously from `jumpTo`, as MapLibre does. */
class FakeCamera {
  center = { lng: 0, lat: 0 };
  zoom = 0;
  bearing = 0;
  pitch = 0;
  jumps = 0;
  private readonly listeners = new Set<() => void>();
  on(_event: string, listener: () => void): this {
    this.listeners.add(listener);
    return this;
  }
  off(_event: string, listener: () => void): this {
    this.listeners.delete(listener);
    return this;
  }
  getCenter = () => this.center;
  getZoom = () => this.zoom;
  getBearing = () => this.bearing;
  getPitch = () => this.pitch;
  jumpTo(camera: {
    center: { lng: number; lat: number };
    zoom: number;
    bearing: number;
    pitch: number;
  }): this {
    this.jumps++;
    this.center = camera.center;
    this.zoom = camera.zoom;
    this.bearing = camera.bearing;
    this.pitch = camera.pitch;
    this.move();
    return this;
  }
  /** What a drag or a zoom by the user does: the camera changes, then `move` fires. */
  userMove(lng: number, lat: number, zoom: number, bearing = 0, pitch = 0): void {
    this.center = { lng, lat };
    this.zoom = zoom;
    this.bearing = bearing;
    this.pitch = pitch;
    this.move();
  }
  get listening(): number {
    return this.listeners.size;
  }
  private move(): void {
    for (const listener of [...this.listeners]) {
      listener();
    }
  }
}

describe('two maps with one camera (swipe map, ADR-0080)', () => {
  const camera = (fake: FakeCamera) => fake as unknown as CameraMap;

  it('gives the follower the leader’s camera at once, then copies every move both ways without an echo', () => {
    const leader = new FakeCamera();
    leader.userMove(25.123456, 45.987654, 6.789);
    const follower = new FakeCamera();
    const unlink = linkCameras(camera(leader), camera(follower));
    expect(follower.center).toEqual({ lng: 25.123456, lat: 45.987654 });
    expect(follower.zoom).toBe(6.789);

    leader.jumps = 0;
    follower.jumps = 0;
    follower.userMove(24, 46, 8, 30, 20);
    expect(leader).toEqual(expect.objectContaining({ zoom: 8, bearing: 30, pitch: 20 }));
    expect(leader.center).toEqual({ lng: 24, lat: 46 });
    // One copy, and the copy's own move is not sent back.
    expect(leader.jumps).toBe(1);
    expect(follower.jumps).toBe(0);

    leader.userMove(23, 44, 5);
    expect(follower.center).toEqual({ lng: 23, lat: 44 });
    expect(follower.zoom).toBe(5);
    expect(leader.jumps).toBe(1);
    expect(follower.jumps).toBe(1);

    unlink();
    expect(leader.listening).toBe(0);
    expect(follower.listening).toBe(0);
    leader.userMove(1, 1, 1);
    expect(follower.zoom).toBe(5);
  });

  it('moves maps of different places by the same amount, and brings both home again', () => {
    const [a, b] = [new FakeCamera(), new FakeCamera()];
    a.userMove(26.1, 44.4, 10);
    b.userMove(23.6, 46.8, 12);
    linkCameras(camera(a), camera(b), 'relative');
    expect([a.jumps, b.jumps]).toEqual([0, 0]);

    const x = (lng: number, zoom: number) => (lng / 360) * 2 ** zoom;
    a.userMove(26.5, 44.4, 10, 20, 10);
    // The same way on screen (at each map's zoom), so a quarter of the degrees two zoom levels closer in.
    expect(x(b.center.lng - 23.6, 12)).toBeCloseTo(x(0.4, 10), 9);
    expect(b.center.lat).toBeCloseTo(46.8, 9);
    expect([b.zoom, b.bearing, b.pitch]).toEqual([12, 20, 10]);
    expect(a.jumps).toBe(0);

    b.userMove(23.6, 46.8, 13);
    expect(a.zoom).toBe(11);
    expect(a.center.lng).toBeCloseTo(26.1, 9);
    a.userMove(26.1, 44.4, 10);
    expect([b.center.lng, b.center.lat, b.zoom]).toEqual([
      expect.closeTo(23.6, 9),
      expect.closeTo(46.8, 9),
      12,
    ]);
  });

  it('passes a move on through a map that two others follow', () => {
    const [a, b, c] = [new FakeCamera(), new FakeCamera(), new FakeCamera()];
    linkCameras(camera(a), camera(b), 'relative');
    linkCameras(camera(a), camera(c), 'relative');
    b.userMove(0, 0, 2);
    expect([a.zoom, c.zoom]).toEqual([2, 2]);
    expect([a.jumps, b.jumps, c.jumps]).toEqual([1, 0, 1]);
  });
});

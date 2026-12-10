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
});

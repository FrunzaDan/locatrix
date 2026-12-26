import type { Centre } from '../place-centres';

/**
 * Places drawn as circles whose area is their number of people (ADR-0134): a map of areas makes empty countryside look
 * big, a map of circles gives each person the same room. Pure sizes; `choropleth-map/place-circles.ts` draws them.
 */

/** One place's circle: where its middle is and how many people it stands for. */
export interface PlaceCircle {
  readonly id: string;
  readonly at: Centre;
  readonly people: number;
}

/** What a map draws as circles instead of filled areas. */
export interface MapCircles {
  readonly places: readonly PlaceCircle[];
  /** The radius (px) of one person at zoom 0 ({@link circleUnit}): a radius is `unit × √people × growth^zoom`. */
  readonly unit: number;
  /** Who a circle stands for, in the place's card ("Residents, 2021: 12,345"); null for a place without a circle. */
  readonly describe: (id: string) => string | null;
}

/** The smallest circle: a village stays a visible dot, also where its people would be less than a pixel. */
export const MIN_RADIUS = 1.25;
/**
 * How much wider a circle gets with each zoom: its area doubles while the land's grows fourfold, so circles that overlap
 * far out part closer in.
 */
export const RADIUS_GROWTH = Math.SQRT2;
/** All circles together cover this share of the country's box when that is {@link FULL_WIDTH} px wide. */
const COVER = 0.25;
const FULL_WIDTH = 520;
/** MapLibre's world is this wide at zoom 0. */
const WORLD_PX = 512;

/** A latitude's distance from the equator on the Web Mercator map, in radians of longitude. */
function mercator(lat: number): number {
  return Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
}

/**
 * The one size of a person, from the country's box and everyone counted: the same at every level of places, on every
 * screen and in every period with as many people. 0 without people or a box.
 */
export function circleUnit(
  total: number,
  bbox: readonly [number, number, number, number] | null,
): number {
  if (!bbox || !(total > 0)) {
    return 0;
  }
  const [west, south, east, north] = bbox;
  const wide = ((east - west) * Math.PI) / 180;
  if (!(wide > 0) || !(north > south)) {
    return 0;
  }
  const box = FULL_WIDTH ** 2 * ((mercator(north) - mercator(south)) / wide);
  const zoom = Math.log2((FULL_WIDTH * 2 * Math.PI) / (WORLD_PX * wide));
  return Math.sqrt((COVER * box) / (Math.PI * total)) / RADIUS_GROWTH ** zoom;
}

/** The radius (px) that is right for `people` at a zoom, before the smallest size. */
function trueRadius(people: number, unit: number, zoom: number): number {
  return unit * Math.sqrt(Math.max(people, 0)) * RADIUS_GROWTH ** zoom;
}

/** The radius (px) a circle is drawn with at a zoom. */
export function circleRadius(people: number, unit: number, zoom: number): number {
  return Math.max(MIN_RADIUS, trueRadius(people, unit, zoom));
}

/** How many people the smallest circle stands for at a zoom: places with fewer are drawn larger than they should be. */
export function smallestTrue(unit: number, zoom: number): number {
  return (MIN_RADIUS / (unit * RADIUS_GROWTH ** zoom)) ** 2;
}

/** A circle of the size legend. */
export interface CircleSize {
  readonly people: number;
  /** Its radius (px) on the map at the zoom shown. */
  readonly radius: number;
}

/** The round numbers of a size legend: 1, 2 and 5 times a power of ten. */
const STEPS = [5, 2, 1] as const;
/** Each circle of the legend stands for at most this share of the next larger one, so they look different. */
const NEXT_SHARE = 0.25;
/** A circle smaller than this says nothing about size. */
const LEAST_RADIUS = 2;

/**
 * Up to `count` round numbers of people with their circles at a zoom, smallest first: the largest is no larger than the
 * largest place and fits `most` px, so the legend stays small however far the reader zooms in.
 */
export function sizeLegend(
  circles: MapCircles,
  zoom: number,
  most: number,
  count = 3,
): CircleSize[] {
  const largest = circles.places.reduce((n, p) => Math.max(n, p.people), 0);
  if (!(circles.unit > 0) || largest < 1) {
    return [];
  }
  const sizes: CircleSize[] = [];
  let limit = largest;
  for (let power = Math.floor(Math.log10(largest)); power >= 0; power--) {
    for (const step of STEPS) {
      const people = step * 10 ** power;
      const radius = trueRadius(people, circles.unit, zoom);
      if (people > limit || radius > most) {
        continue;
      }
      if (radius < LEAST_RADIUS || sizes.length === count) {
        return sizes.reverse();
      }
      sizes.push({ people, radius });
      limit = people * NEXT_SHARE;
    }
  }
  return sizes.reverse();
}

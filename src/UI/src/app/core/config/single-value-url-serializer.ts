import { Injectable } from '@angular/core';
import { DefaultUrlSerializer, Params, UrlTree } from '@angular/router';

/** The parameters with one text each: the first of a repeated one. */
export function firstValues(params: Params): Params {
  return Object.fromEntries(
    Object.entries(params).map(([name, value]: [string, unknown]) => [
      name,
      Array.isArray(value) ? (value as unknown[])[0] : value,
    ]),
  );
}

/**
 * Reads an address in which a query parameter is repeated (`?places=a&places=b`) with its first value only. The router
 * gives a repeated parameter as a list, while every page reads its parameters as texts (lists are written with commas),
 * so such a link stopped the page from drawing. Here once for every page: their inputs, guards and services all read
 * what this parses, and the router writes the address back without the repeats.
 */
@Injectable()
export class SingleValueUrlSerializer extends DefaultUrlSerializer {
  override parse(url: string): UrlTree {
    const tree = super.parse(url);
    tree.queryParams = firstValues(tree.queryParams);
    return tree;
  }
}

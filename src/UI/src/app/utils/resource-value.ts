import { Resource } from '@angular/core';

/**
 * Current value of a resource, or undefined while it is loading or has failed.
 * `Resource.value()` throws in the error state, so derived signals read through this and let the view show the
 * error from `resource.error()` instead of crashing the whole render.
 */
export function valueOf<T>(resource: Resource<T>): T | undefined {
  return resource.hasValue() ? resource.value() : undefined;
}

/** Whether every resource holds data of `datasetId`, or one has failed (the view then shows its error). */
export function settledFor(
  datasetId: string,
  ...resources: Resource<{ readonly datasetId: string } | undefined>[]
): boolean {
  return (
    resources.some((r) => !!r.error()) ||
    resources.every((r) => valueOf(r)?.datasetId === datasetId)
  );
}

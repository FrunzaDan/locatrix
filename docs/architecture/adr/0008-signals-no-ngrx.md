# ADR-0008: Angular Signals + RxJS, no NgRx

**Status:** Accepted (2026-12-02)

## Decision
UI and derived state use Signals (`signal`, `computed`, `linkedSignal`). I/O uses `HttpClient` observables,
cached with `shareReplay` in the data source and exposed as signals by small injectable stores.
No NgRx Store or ComponentStore.

## Revisit when
Several features share mutable server state with optimistic updates (Milestone 2+ with an API), at which
point `@ngrx/signals` (verified v22 available) is the first candidate.

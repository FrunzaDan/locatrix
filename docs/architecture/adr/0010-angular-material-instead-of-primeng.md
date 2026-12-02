# ADR-0010: Angular Material + CDK instead of PrimeNG

**Status:** Accepted (2026-12-02). Supersedes [ADR-0005](0005-ui-component-library-primeng.md).

## Context
ADR-0005 chose PrimeNG 22 assuming an open-source licence. While verifying the running app, the browser
console showed `[PrimeUI] PrimeUI license is not configured`. Inspection of the installed packages showed:

- `primeng` 22.x depends on `@primeui/license-manager`; `providePrimeNG()` verifies a licence key and, if it
  is missing or invalid, logs a warning and injects an "Invalid PrimeUI License" banner into the page.
- `primeng`, `primeicons` and `@primeuix/themes` declare `SEE LICENSE IN LICENSE.md`. That file is the
  **PrimeUI License** (PrimeTek): a free *Community License* only for organisations under USD 1M revenue,
  under 5 developers, under 10 employees and under USD 3M funding (renewed annually), otherwise a paid
  per-developer *Commercial License*. Terms: https://primeui.dev/licenses/community,
  https://primeui.dev/licenses/commercial.
- Every PrimeNG release compatible with Angular 22 (22.0.0 – 22.1.6) includes the licence manager;
  PrimeNG 21.x (no licence manager) only supports Angular 21.

Locatrix is meant to become a product whose commercial status, team size and funding are not known yet.
A UI dependency whose cost depends on those factors, which shows a banner without a key, and which must be
renewed annually is not an acceptable default for the platform's foundation.

## Options
1. Keep PrimeNG under the Community License: free today if the owner is eligible; needs a key in every
   environment, re-confirmation each year, and a paid licence once any threshold is crossed.
2. Pin PrimeNG 21: incompatible with Angular 22 (the brief requires the latest Angular).
3. **Angular Material + CDK 22** (MIT, maintained by the Angular team, released in lock-step with Angular).
4. Headless libraries (Spartan / ng-primitives): MIT, but more UI to build and less mature.

## Decision
Option 3. Angular Material 22 (Material 3 theme via `mat.theme`, indigo primary, density −2) and the CDK.
Icons are inline SVG from Google Material Symbols (Apache-2.0), only the ~34 icons in use, generated into
`shared/ui/icons.ts` and rendered by `lx-icon`; no icon font download. Status chips are a small local
component (`lx-status-tag`), always icon + label.

Replacements: `p-table` → `mat-table` + `MatSort` + `MatPaginator`; `p-select` → `mat-select` with
`mat-optgroup` (wrapped as `lx-indicator-select`); `p-multiselect` → chip grid + autocomplete (type-ahead
over ~3,200 places, diacritics-insensitive); `p-tabs` → `mat-tab-group`; `pButton` → `matButton`.

## Consequences
+ All runtime UI dependencies are permissively licensed (MIT / Apache-2.0 / BSD-3-Clause); no keys, no
  banners, no revenue thresholds.
+ Same release train as Angular, so upgrades follow `ng update`.
+ Initial bundle went down (≈142 kB → ≈127 kB transferred) because the icon font and PrimeUI theme
  runtime are gone.
− Material's table has no built-in column filtering or CSV export; Locatrix already implements export
  itself, and filtering is done with signals before data reaches the table.
− Material look needs token overrides to stay neutral (done in `src/styles.scss`).

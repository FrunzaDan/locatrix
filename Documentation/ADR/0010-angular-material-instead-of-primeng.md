# ADR-0010: Angular Material + CDK instead of PrimeNG

**Status:** Accepted (2026-12-02). Supersedes [ADR-0005](0005-ui-component-library-primeng.md).

## Context
The running app logged `[PrimeUI] PrimeUI license is not configured`. Verified in the installed packages: `primeng`
22.x depends on `@primeui/license-manager`, shows an "Invalid PrimeUI License" banner without a key, and `primeng`,
`primeicons` and `@primeuix/themes` are under the **PrimeUI License**: a free Community License only under USD 1M
revenue, 5 developers, 10 employees and USD 3M funding (renewed yearly), otherwise paid per developer
(https://primeui.dev/licenses/community, https://primeui.dev/licenses/commercial). Every PrimeNG release for
Angular 22 (22.0.0–22.1.6) includes it; PrimeNG 21 supports only Angular 21.

## Decision
Angular Material 22 + CDK (MIT, released with Angular): Material 3 theme via `mat.theme`, density −2. Icons are
inline SVG from Google Material Symbols (Apache-2.0), only those in use, rendered by `lx-icon`. Status chips are
`lx-status-tag` (icon + label). Headless libraries (Spartan, ng-primitives) were rejected as less mature.

## Consequences
+ All runtime UI dependencies are permissive (MIT / Apache-2.0 / BSD-3-Clause); no keys, banners or thresholds.
+ Upgrades follow `ng update`; initial bundle went from ≈142 kB to ≈127 kB transferred.
− Material's table has no column filters; filtering is done with signals before the table.

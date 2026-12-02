# ADR-0005: PrimeNG as UI component library

**Status:** Superseded by [ADR-0010](0010-angular-material-instead-of-primeng.md) (2026-12-02): PrimeNG 22 turned
out to require a PrimeUI licence key (Community or Commercial licence), verified in the installed packages.

## Context
The UI is data-dense (tables with sort/filter/paging, multiselects, sliders, tabs) and should look like a
modern B2B SaaS, not a government portal or a Google product. Verified: PrimeNG 22.1.6 and Angular Material
22.3.2 both support Angular 22.

## Options
Angular Material (solid, but Material look and a minimal table); PrimeNG (rich data components, token-based
theming); Spartan/ng-primitives (headless, more work); Kendo (commercial).

## Decision
PrimeNG 22 with the Aura preset, customized through design tokens in `app.config.ts` + global SCSS variables.

## Consequences
+ Rich table and filtering components out of the box; neutral, customizable look.
− Historic churn between PrimeNG majors. Mitigation: wrap repeated patterns in `shared/ui`, and keep PrimeNG
  out of domain/data-access.

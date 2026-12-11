import { signal } from '@angular/core';
import { UnitForms } from '../../interfaces/catalog';

/**
 * The plural forms of the catalog's count units in the build's language (`Catalog.unitForms`, ADR-0029): unit text as
 * the app shows it → plural category → form. Set once when the catalog loads (`CatalogStore`); a signal, so a computed
 * text that formatted a value before the catalog arrived is written again. Empty until then, and with data published
 * before the forms existed: every unit is then written as its catalog text, as before.
 */
const registered = signal<UnitForms>({});

/** Registers the loaded catalog's forms (keyed by the unit text the build shows); `undefined` clears them. */
export function registerUnitForms(forms: UnitForms | undefined): void {
  registered.set(forms ?? {});
}

/** The registered forms (for tests and for code that formats outside `formatValue`). */
export function registeredUnitForms(): UnitForms {
  return registered();
}

/**
 * The form of `unit` for a plural category: "unit" for `one`, "de unități" for Romanian `other`; the unit's own text
 * when it has no forms or none for that category (English `other` is the unit itself).
 */
export function unitForm(forms: UnitForms, unit: string, category: Intl.LDMLPluralRule): string {
  return Object.prototype.hasOwnProperty.call(forms, unit) ? (forms[unit][category] ?? unit) : unit;
}

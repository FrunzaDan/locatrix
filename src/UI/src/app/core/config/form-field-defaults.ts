import { MAT_FORM_FIELD_DEFAULT_OPTIONS } from '@angular/material/form-field';
import { Provider } from '@angular/core';

/**
 * Outlined, compact form fields without reserved hint space (filters sit in dense toolbars). Each component that draws
 * a `mat-form-field` lists this in its `providers`, not the application config: the token lives in Material's
 * form-field chunk (with `@angular/forms`, about 100 kB), which the first page does not need, so the root must not
 * import it (initial-bundle budget).
 */
export const FORM_FIELD_DEFAULTS: Provider = {
  provide: MAT_FORM_FIELD_DEFAULT_OPTIONS,
  useValue: { appearance: 'outline', subscriptSizing: 'dynamic' },
};

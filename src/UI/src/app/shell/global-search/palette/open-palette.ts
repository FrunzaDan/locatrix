import { Dialog, DialogRef } from '@angular/cdk/dialog';
import { Overlay } from '@angular/cdk/overlay';
import { Injector } from '@angular/core';
import { CommandPaletteComponent } from './command-palette.component';
import { SEARCH_LABEL } from './palette-texts';

/**
 * Opens the command palette in a CDK dialog (UX wave 3, ADR-0079): modal, focus kept inside, the field focused,
 * Escape or a click outside closes it and the focus goes back where it was. Loaded with the palette on first use
 * (`import()` from the top bar's button), so neither is in the first download.
 */
export function openPalette(injector: Injector): DialogRef<unknown, CommandPaletteComponent> {
  const overlay = injector.get(Overlay);
  return injector.get(Dialog).open(CommandPaletteComponent, {
    injector,
    ariaLabel: SEARCH_LABEL,
    ariaModal: true,
    autoFocus: '#lx-palette-input',
    restoreFocus: true,
    hasBackdrop: true,
    panelClass: 'lx-palette-pane',
    width: 'min(820px, calc(100vw - 24px))',
    positionStrategy: overlay.position().global().centerHorizontally().top('min(12vh, 96px)'),
  });
}

import { ChangeVerdict, ControlVerdict } from './links';

/** The words of the "Links found" tab's chips. */

export function controlName(id: string): string {
  switch (id) {
    case 'size':
      return $localize`:Name of the size control of a link@@links.panel.controlSize:Size (population density)`;
    case 'wealth':
      return $localize`:Name of the wealth control of a link@@links.panel.controlWealth:Wealth`;
    case 'age':
      return $localize`:Name of the age control of a link (the ageing index)@@links.panel.controlAge:Age structure (ageing index)`;
  }
  return id;
}

export function verdictLabel(verdict: ControlVerdict): string {
  switch (verdict) {
    case 'holds':
      return $localize`:Chip, the link keeps its strength under a control@@links.panel.holds:holds`;
    case 'weakens':
      return $localize`:Chip, the link is weaker under a control@@links.panel.weakens:weakens`;
    case 'vanishes':
      return $localize`:Chip, the link disappears under a control@@links.panel.vanishes:almost vanishes`;
    default:
      return $localize`:Chip, the link reverses sign under a control@@links.panel.flips:turns the other way`;
  }
}

export function changeVerdictLabel(verdict: ChangeVerdict): string {
  switch (verdict) {
    case 'together':
      return $localize`:Chip, the two indicators also changed together over the years (same sign, at least 0.2)@@links.panel.changeTogether:change together`;
    case 'opposite':
      return $localize`:Chip, the changes of the two indicators go the other way than the link@@links.panel.changeOpposite:change in opposite ways`;
    default:
      return $localize`:Chip, the link does not show in the changes of the two indicators@@links.panel.changeNone:do not change together`;
  }
}

import type { IconName } from '../../core/config/icons.constants';
import type { Licence } from '../../interfaces/catalog';

/** What a licence allows, in four words (read from the catalog's licence fields, no source id named). */
export type LicenceKind = 'open' | 'share-alike' | 'restricted' | 'not-stated';

/**
 * Open, share-alike (the licence's id or name says ODbL, "-SA" or share-alike), restricted (the catalog says
 * commercial use is not allowed) or not stated (commercial terms unconfirmed or the id says so).
 */
export function licenceKind(licence: Pick<Licence, 'id' | 'name' | 'commercialUse'>): LicenceKind {
  if (licence.commercialUse === 'not-allowed') return 'restricted';
  if (licence.commercialUse === 'unconfirmed' || /not-?stated/i.test(licence.id)) {
    return 'not-stated';
  }
  return /odbl|(^|[-\s])sa([-\s\d]|$)|share-?alike|open database/i.test(
    `${licence.id} ${licence.name}`,
  )
    ? 'share-alike'
    : 'open';
}

export const LICENCE_KIND_ICONS: Readonly<Record<LicenceKind, IconName>> = {
  open: 'lock_open',
  'share-alike': 'share',
  restricted: 'license',
  'not-stated': 'help',
};

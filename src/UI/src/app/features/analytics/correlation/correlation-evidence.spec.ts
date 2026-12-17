import {
  evidenceControlVerdict,
  PARTIAL_FLOOR,
  WEAKEN_SHARE,
  WITHIN_SHARE,
} from '../../../shared/analytics/evidence';
import * as links from '../links/links';

describe('evidence ladder and the links agree on what a control did (ADR-0058, ADR-0091)', () => {
  it('uses the links’ three numbers', () => {
    expect(PARTIAL_FLOOR).toBe(links.PARTIAL_FLOOR);
    expect(WEAKEN_SHARE).toBe(links.WEAKEN_SHARE);
    expect(WITHIN_SHARE).toBe(links.WITHIN_SHARE);
  });

  it('gives the links’ verdict from |ρ| 0.3 (a stronger partial ρ is still "holds" there)', () => {
    for (let rho = -1; rho <= 1; rho += 0.05) {
      for (let partial = -1; partial <= 1; partial += 0.05) {
        if (Math.abs(rho) >= PARTIAL_FLOOR) {
          const verdict = evidenceControlVerdict(rho, partial);
          expect(verdict === 'strengthens' ? 'holds' : verdict).toBe(
            links.controlVerdict(rho, partial),
          );
        }
      }
    }
  });
});

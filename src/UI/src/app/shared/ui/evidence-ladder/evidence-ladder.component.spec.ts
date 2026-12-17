import { TestBed } from '@angular/core/testing';
import { GeographyStore } from '../../../core/stores/geography-store.service';
import { Evidence, weighEvidence } from '../../analytics/evidence';
import { evidenceContext } from '../../analytics/evidence-relations';
import { testRelations } from '../../../testing/test-relations';
import { EvidenceLadderComponent } from './evidence-ladder.component';

/** The evidence of two indicators of the relations fixture. */
function fixtureEvidence(xId: string, yId: string, sensitive = false): Evidence {
  const artifact = testRelations();
  const xe = artifact.indicators.find((i) => i.indicatorId === xId)!;
  const ye = artifact.indicators.find((i) => i.indicatorId === yId)!;
  const context = evidenceContext(artifact, xe, ye);
  const points = artifact.places.flatMap((id, i) => {
    const x = xe.values[i];
    const y = ye.values[i];
    return x === null || y === null ? [] : [context.point(id, x, y)];
  });
  return weighEvidence({ ...context, points, sensitive });
}

describe('EvidenceLadderComponent (ADR-0091)', () => {
  beforeEach(() =>
    TestBed.configureTestingModule({
      providers: [
        {
          provide: GeographyStore,
          useValue: { entity: (id: string) => ({ id, name: `Place ${id.slice(3)}` }) },
        },
      ],
    }),
  );

  async function render(evidence: Evidence, compact = false) {
    const fixture = TestBed.createComponent(EvidenceLadderComponent);
    fixture.componentRef.setInput('evidence', evidence);
    fixture.componentRef.setInput('xName', 'Jobs');
    fixture.componentRef.setInput('yName', 'Turnout');
    fixture.componentRef.setInput('controlNames', { size: 'Population density' });
    fixture.componentRef.setInput('compact', compact);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('lists every check with its status in words and the grade with its rule', async () => {
    const evidence = fixtureEvidence('grants', 'roads');
    const el = await render(evidence);
    const rows = el.querySelectorAll('li.check');
    expect(rows.length).toBe(evidence.checks.length);
    // The checks not made are folded away under "Not tested (k)".
    const notMade = evidence.checks.filter((c) => c.status === 'na').length;
    expect(el.querySelectorAll('details.not-made li').length).toBe(notMade);
    expect(el.querySelector('details.not-made summary')?.textContent).toContain(`(${notMade})`);
    expect(el.querySelector('.grade')?.textContent?.trim()).toBe('True by construction');
    expect(el.querySelector('.why')?.textContent).toContain('same population');
    const denominator = [...rows].find((r) => r.textContent?.includes('Shared population'))!;
    expect(denominator.querySelector('.status')?.textContent).toBe('Fails');
    expect(denominator.querySelector('.text')?.textContent).toMatch(/Shuffling .* ρ = \d\.\d\d/);
    expect(el.textContent).toContain('Holding Population density fixed');
    // Icons are decorative: the status is written.
    expect(el.querySelector('lx-icon')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('names the most influential place, but not for a sensitive pair', async () => {
    const named = await render(fixtureEvidence('jobs', 'density'));
    expect(named.textContent).toMatch(/Without Place \d+, the place that moves it most/);
    const unnamed = await render(fixtureEvidence('jobs', 'turnout', true));
    expect(unnamed.textContent).toContain('Without the place that moves it most');
    expect(unnamed.textContent).not.toMatch(/XX_\d|Place \d/);
  });

  it('shows only the grade chip when compact, with the checks in its description', async () => {
    const el = await render(fixtureEvidence('grants', 'roads'), true);
    expect(el.querySelectorAll('li').length).toBe(0);
    const chip = el.querySelector('.grade')!;
    expect(chip.getAttribute('tabindex')).toBe('0');
    expect(chip.getAttribute('title')).toContain('Shared population: Fails.');
    expect(chip.querySelector('.lx-visually-hidden')?.textContent).toContain('Strength: Passes.');
  });
});

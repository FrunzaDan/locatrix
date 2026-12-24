import { TestBed } from '@angular/core/testing';
import { IndicatorConcept } from '../../../interfaces/catalog';
import { PopulationWhoComponent } from './population-who.component';

describe('PopulationWhoComponent', () => {
  const words = async (concept?: IndicatorConcept): Promise<string> => {
    const fixture = TestBed.createComponent(PopulationWhoComponent);
    fixture.componentRef.setInput('concept', concept);
    await fixture.whenStable();
    return (fixture.nativeElement as HTMLElement).textContent;
  };

  it('says whom a population counts, and nothing for any other figure', async () => {
    expect(await words('population.domicile')).toBe('registered here');
    expect(await words('population.resident')).toBe('living here');
    expect(await words('area.km2')).toBe('');
    expect(await words()).toBe('');
  });
});

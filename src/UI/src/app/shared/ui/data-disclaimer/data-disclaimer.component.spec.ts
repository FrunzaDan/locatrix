import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { APP_CONFIG, AppConfig } from '../../../core/config/app-config.constants';
import { DataDisclaimerComponent } from './data-disclaimer.component';

describe('DataDisclaimerComponent', () => {
  const config: Partial<AppConfig> = { appName: 'TestApp' };

  function element(compact: boolean, aboutLink?: boolean): HTMLElement {
    TestBed.configureTestingModule({
      providers: [{ provide: APP_CONFIG, useValue: config }, provideRouter([])],
    });
    const fixture = TestBed.createComponent(DataDisclaimerComponent);
    fixture.componentRef.setInput('compact', compact);
    if (aboutLink !== undefined) {
      fixture.componentRef.setInput('aboutLink', aboutLink);
    }
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  function render(compact: boolean): string {
    return element(compact).textContent ?? '';
  }

  it('names the app, says it is not affiliated and that data are provided as is', () => {
    const text = render(false);
    expect(text).toContain('TestApp is not affiliated with or endorsed by the data publishers');
    expect(text).toContain('provided as is');
    expect(text).toContain('values computed by TestApp are marked');
  });

  it('has a one-line compact form', () => {
    const text = render(true);
    expect(text).toContain('Not affiliated with or endorsed by the data publishers');
    expect(text).not.toContain('TestApp');
  });

  it('links to the about and methodology page unless told not to', () => {
    const link = element(false).querySelector('a');
    expect(link?.textContent?.trim()).toBe('About the data and methodology');
    expect(link?.getAttribute('href')).toBe('/about');
    TestBed.resetTestingModule();
    expect(element(true, false).querySelector('a')).toBeNull();
  });
});

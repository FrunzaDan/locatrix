import { TestBed } from '@angular/core/testing';
import { APP_CONFIG, AppConfig } from '../../constants/app-config.constants';
import { DataDisclaimerComponent } from './data-disclaimer.component';

describe('DataDisclaimerComponent', () => {
  const config: Partial<AppConfig> = { appName: 'TestApp' };

  function render(compact: boolean): string {
    TestBed.configureTestingModule({ providers: [{ provide: APP_CONFIG, useValue: config }] });
    const fixture = TestBed.createComponent(DataDisclaimerComponent);
    fixture.componentRef.setInput('compact', compact);
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).textContent ?? '';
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
});

import { TestBed } from '@angular/core/testing';
import { LinkNoticeComponent } from './link-notice.component';

describe('LinkNoticeComponent', () => {
  function render(notices: readonly string[]) {
    const fixture = TestBed.createComponent(LinkNoticeComponent);
    fixture.componentRef.setInput('notices', notices);
    fixture.detectChanges();
    return fixture;
  }

  it('renders nothing without notices', () => {
    const fixture = render([]);
    expect(fixture.nativeElement.querySelector('.link-notice')).toBeNull();
  });

  it('lists each notice and emits on dismiss', () => {
    const fixture = render(['“x” is not a map level; showing County.', 'Second.']);
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('[role="status"]')?.textContent).toContain(
      'Parts of this link could not be used.',
    );
    expect(root.querySelectorAll('li').length).toBe(2);
    let dismissed = 0;
    fixture.componentInstance.dismissed.subscribe(() => dismissed++);
    root.querySelector<HTMLButtonElement>('button[aria-label="Dismiss"]')!.click();
    expect(dismissed).toBe(1);
  });
});

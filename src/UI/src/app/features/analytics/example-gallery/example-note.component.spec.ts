import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ExampleNoteComponent } from './example-note.component';

const EXAMPLE = {
  id: 'spread',
  title: 'Spread',
  question: 'Is it more even?',
  lookFor: 'The line.',
  caveats: ['A caveat.'],
};

describe('ExampleNoteComponent (ADR-0145)', () => {
  it('shows the question, what to look for and the caveats; the way back only once changed', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([{ path: '**', children: [] }])] });
    const fixture = TestBed.createComponent(ExampleNoteComponent);
    fixture.componentRef.setInput('example', EXAMPLE);
    fixture.componentRef.setInput('tab', 'gaps');
    fixture.componentRef.setInput('headingLevel', 4);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    document.body.append(el);
    const heading = el.querySelector('h3')!;
    expect(heading.id).toBe('gaps-look-for-spread');
    expect(heading.getAttribute('aria-level')).toBe('4');
    for (const text of ['Spread', 'Is it more even?', 'The line.', 'A caveat.']) {
      expect(el.textContent).toContain(text);
    }
    expect(el.querySelector('.changed')).toBeNull();

    fixture.componentRef.setInput('back', { gapind: 'xx-gdp/gdp', gapw: null });
    await fixture.whenStable();
    const back = el.querySelector<HTMLAnchorElement>('.changed a')!;
    expect(back.getAttribute('href')).toContain('gapind=xx-gdp%2Fgdp');
    back.click();
    expect(document.activeElement).toBe(el.querySelector('.look-for'));
    el.remove();
  });
});

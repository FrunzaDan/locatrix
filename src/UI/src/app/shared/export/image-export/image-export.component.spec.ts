import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ImageFooter, ImageSnapshot, ImageTarget } from '../image-credits';
import { ImageExportComponent } from './image-export.component';

const footer: ImageFooter = {
  title: 'Population, 2024, by county',
  computed: true,
  notes: ['(b - a) / a'],
  attributions: ['INS TEMPO'],
  disclaimer: 'Data as published.',
};

function card(): HTMLElement {
  const el = document.createElement('section');
  el.innerHTML = `<h3>Demography</h3><table><caption>Population</caption>
    <thead><tr><th>Indicator</th><th class="num">Value</th></tr></thead>
    <tbody><tr><th>Residents</th><td class="num">1,200</td></tr></tbody></table>`;
  return el;
}

describe('ImageExportComponent', () => {
  const snacks: string[] = [];

  async function render(target: ImageTarget | HTMLElement | null, withFooter = true) {
    snacks.length = 0;
    TestBed.configureTestingModule({
      providers: [{ provide: MatSnackBar, useValue: { open: (m: string) => snacks.push(m) } }],
    });
    const fixture = TestBed.createComponent(ImageExportComponent);
    fixture.componentRef.setInput('target', target);
    fixture.componentRef.setInput('footer', withFooter ? footer : null);
    fixture.componentRef.setInput('fileName', 'population');
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    return { fixture, root, button: () => root.querySelector<HTMLButtonElement>('button')! };
  }

  /** A canvas that records what is drawn and gives a PNG blob. */
  function stubCanvas(): { texts: string[]; restore: () => void } {
    const texts: string[] = [];
    const context = new Proxy(
      { measureText: (t: string) => ({ width: t.length * 6 }) },
      {
        get: (target, key) =>
          key in target
            ? (target as Record<string | symbol, unknown>)[key]
            : key === 'fillText'
              ? (t: string) => texts.push(t)
              : () => undefined,
        set: () => true,
      },
    );
    const getContext = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(context as unknown as CanvasRenderingContext2D);
    const toBlob = vi
      .spyOn(HTMLCanvasElement.prototype, 'toBlob')
      .mockImplementation((cb) => cb(new Blob(['png'], { type: 'image/png' })));
    return {
      texts,
      restore: () => {
        getContext.mockRestore();
        toBlob.mockRestore();
      },
    };
  }

  it('is disabled until there is a target and a footer', async () => {
    const none = await render(null);
    expect(none.button().disabled).toBe(true);
    TestBed.resetTestingModule();
    const noFooter = await render(card(), false);
    expect(noFooter.button().disabled).toBe(true);
    TestBed.resetTestingModule();
    const ready = await render(card());
    expect(ready.button().disabled).toBe(false);
    expect(ready.button().textContent).toContain('Download image');
  });

  it('says why it is disabled when the page gives a reason, and stays reachable to say it', async () => {
    const { fixture, button } = await render(card(), false);
    fixture.componentRef.setInput('disabledReason', 'Choose an indicator first.');
    await fixture.whenStable();
    expect(button().disabled).toBe(false);
    expect(button().getAttribute('aria-disabled')).toBe('true');
    const describedBy = button().getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(describedBy)?.textContent).toBe('Choose an indicator first.');
    button().click();
    expect(button().getAttribute('aria-busy')).toBeNull();
    // With a footer there is nothing to explain.
    fixture.componentRef.setInput('footer', footer);
    await fixture.whenStable();
    expect(button().getAttribute('aria-disabled')).not.toBe('true');
    expect(button().getAttribute('aria-describedby')).toBeNull();
  });

  it('puts the footer lines in data-footer', async () => {
    const { root } = await render(card());
    const text = root.getAttribute('data-footer') ?? '';
    expect(text).toContain('Population, 2024, by county');
    expect(text).toContain('(b - a) / a');
    expect(text).toContain('INS TEMPO');
    expect(text).toContain('Data as published.');
  });

  it('draws a card and its footer and downloads a PNG named after the file', async () => {
    const canvas = stubCanvas();
    const created = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const names: string[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      names.push(this.download);
    });
    try {
      const { fixture, button } = await render(card());
      button().click();
      await vi.waitFor(() => expect(names).toEqual(['population.png']));
      await fixture.whenStable();
      expect(created).toHaveBeenCalledOnce();
      expect(canvas.texts).toContain('Demography');
      expect(canvas.texts).toContain('Residents');
      expect(canvas.texts.some((t) => t.includes('Data as published.'))).toBe(true);
      expect(snacks).toEqual(['Image downloaded']);
    } finally {
      canvas.restore();
      click.mockRestore();
      created.mockRestore();
    }
  });

  it('says so when the browser refuses to read the map (tainted canvas)', async () => {
    const error = new Error('tainted');
    error.name = 'SecurityError';
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const target: ImageTarget = {
      exportImage: (): Promise<ImageSnapshot> => Promise.reject(error),
    };
    const { button } = await render(target);
    button().click();
    await vi.waitFor(() => expect(snacks).toHaveLength(1));
    expect(snacks[0]).toContain('CORS');
  });

  it('says the image could not be made for any other failure', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const target: ImageTarget = {
      exportImage: (): Promise<ImageSnapshot> => Promise.reject(new Error('no map')),
    };
    const { button } = await render(target);
    button().click();
    await vi.waitFor(() => expect(snacks).toEqual(['The image could not be made.']));
  });
});

import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { IconComponent } from '../../../shared/ui/icon/icon.component';
import { ShowOnMap } from './analyst-answer';
import { AnalystAnswerComponent } from './analyst-answer.component';
import { CommandAction, parseCommand } from './command-parser';
import { commandLine, problemText, templateInput } from './command-text';
import { GodsEyeAnalyst } from './gods-eye-analyst';
import { GodsEyeCommands } from './gods-eye-commands';
import { tabTarget } from './tab-wrap';

/** Said once a command has run (the line it ran). */
const DONE = (line: string) =>
  $localize`:Said by a screen reader after a command of the command box ran; line is what it did@@command.box.done:Done: ${line}:line:`;

/**
 * Wave A (ADR-0073), agent A5: the command box of God's Eye. `Ctrl+K` / `⌘K`, or `/` outside a text field (and on the
 * focused map), opens a small dialog with one input and the matching commands (the combobox pattern: arrows, Enter,
 * Esc closes and gives focus back). Commands are read by fixed rules in the build's language (`command-parser.ts`), no
 * language model; they act through the page's services (`GodsEyeCommands`). The polite region speaks only when a
 * command runs, a key of the page changes something, or Enter finds nothing to run. Wave C (ADR-0075): a question
 * ("count fires in Cluj", "top 5 counties by population") is answered in the box (`GodsEyeAnalyst`), in an answer card
 * under the list whose sentence the polite region says once, when the answer is shown; its "Show on map" runs it.
 */
@Component({
  selector: 'lx-gods-eye-command',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, MatIconButton, AnalystAnswerComponent],
  templateUrl: './gods-eye-command.component.html',
  styleUrl: './gods-eye-command.component.scss',
  host: { '(document:keydown)': 'onDocumentKey($event)' },
})
export class GodsEyeCommandComponent {
  private readonly commands = new GodsEyeCommands();
  protected readonly analyst = new GodsEyeAnalyst();
  private readonly injector = inject(Injector);
  private readonly input = viewChild<ElementRef<HTMLInputElement>>('input');

  /** The page opens and closes its table (focus moves to the table's heading or back to its button). */
  readonly tableOpened = output<void>();
  readonly tableClosed = output<void>();

  protected readonly isOpen = signal(false);
  protected readonly text = signal('');
  protected readonly active = signal(0);
  /** The polite region's words (see the class comment). */
  protected readonly said = signal('');
  private returnTo: HTMLElement | null = null;

  protected readonly result = computed(() => parseCommand(this.text(), this.commands.context()));
  protected readonly lines = computed(() =>
    this.result().actions.map((action) => ({
      action,
      ...commandLine(action, this.commands.countryName()),
    })),
  );
  protected readonly problem = computed(() => {
    const problem = this.result().problem;
    return problem ? problemText(problem) : null;
  });
  protected readonly activeId = computed(() =>
    this.lines().length > 0 ? `lx-command-option-${this.active()}` : null,
  );

  /** Opens the box; focus returns to `returnTo` (the element focused now, by default) when it closes. */
  open(returnTo: Element | null = document.activeElement): void {
    if (!this.isOpen()) {
      this.returnTo = returnTo instanceof HTMLElement ? returnTo : null;
      this.text.set('');
      this.active.set(0);
      this.analyst.clear();
      this.isOpen.set(true);
    }
    afterNextRender(() => this.input()?.nativeElement.focus(), { injector: this.injector });
  }

  close(): void {
    if (!this.isOpen()) {
      return;
    }
    this.isOpen.set(false);
    this.analyst.clear();
    const target = this.returnTo;
    this.returnTo = null;
    if (target?.isConnected) {
      target.focus();
    }
  }

  /** Something a page key did, for the polite region (emptied first, so the same words twice are read twice). */
  say(text: string): void {
    this.said.set('');
    setTimeout(() => this.said.set(text), 50);
  }

  /** `Ctrl+K` / `⌘K` anywhere on the page, `/` outside a text field; the focused map hands `/` to the page itself. */
  protected onDocumentKey(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.altKey) {
      return;
    }
    const commandK = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k';
    const slash = event.key === '/' && !event.ctrlKey && !event.metaKey && !typingIn(event.target);
    if (commandK || (slash && !this.isOpen())) {
      event.preventDefault();
      this.open();
    }
  }

  /**
   * Keys anywhere in the open box, on its input, buttons and links: Escape closes it; Tab and Shift+Tab stay inside
   * (it is modal). A few lines of our own rather than the CDK focus trap,
   * whose code would join the app's first download (the shell already loads `@angular/cdk/a11y`).
   */
  protected onBoxKey(event: KeyboardEvent, box: HTMLElement): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.close();
      return;
    }
    if (event.key !== 'Tab') {
      return;
    }
    const focusable = [...box.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const target = tabTarget(focusable, document.activeElement, event.shiftKey);
    if (target) {
      event.preventDefault();
      target.focus();
    }
  }

  protected onInput(value: string): void {
    this.text.set(value);
    this.active.set(0);
    // A new text drops the answer to the last question (it answered another one).
    this.analyst.clear();
  }

  protected onKey(event: KeyboardEvent): void {
    const count = this.lines().length;
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        event.preventDefault();
        if (count > 0) {
          const step = event.key === 'ArrowDown' ? 1 : -1;
          this.active.set((this.active() + step + count) % count);
          this.scrollActive();
        }
        break;
      case 'Enter':
        event.preventDefault();
        if (count > 0) {
          this.pick(Math.min(this.active(), count - 1));
        } else {
          this.say(this.problem() ?? '');
        }
        break;
    }
  }

  protected pick(index: number): void {
    const line = this.lines()[index];
    if (!line || line.disabled) {
      if (line) {
        this.say(`${line.text}. ${line.detail}`);
      }
      return;
    }
    const action: CommandAction = line.action;
    if (action.kind === 'question') {
      // Answered in the box; said once, when the answer is shown (not while it loads).
      this.analyst.ask(action.question, (answer) => this.say(answer.sentence));
      return;
    }
    if (action.kind === 'template' || action.kind === 'help') {
      this.setInput(action.kind === 'template' ? templateInput(action.command) : '');
      return;
    }
    this.close();
    this.commands.run(
      action,
      () => this.tableOpened.emit(),
      () => this.tableClosed.emit(),
    );
    this.say(DONE(line.text));
  }

  /** An answer's "Show on map": closes the box and shows the answer's place, layer or point. */
  protected showOnMap(target: ShowOnMap): void {
    const sentence = this.analyst.state()?.answer?.sentence ?? '';
    this.close();
    this.analyst.show(target);
    this.say(DONE(sentence));
  }

  private setInput(value: string): void {
    this.text.set(value);
    this.active.set(0);
    const input = this.input()?.nativeElement;
    if (input) {
      input.value = value;
      input.focus();
    }
  }

  private scrollActive(): void {
    afterNextRender(
      () => document.getElementById(this.activeId() ?? '')?.scrollIntoView?.({ block: 'nearest' }),
      { injector: this.injector },
    );
  }
}

/** What Tab can reach inside the box (its options keep focus in the input, `aria-activedescendant`). */
const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), [href], [tabindex="0"]';

/** Whether a key goes into a text field (an input that takes text, a text area, a select or editable content). */
function typingIn(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  if (target.isContentEditable || target instanceof HTMLTextAreaElement) {
    return true;
  }
  if (target instanceof HTMLSelectElement) {
    return true;
  }
  if (target instanceof HTMLInputElement) {
    return !['button', 'checkbox', 'radio', 'range', 'submit', 'reset', 'color', 'file'].includes(
      target.type,
    );
  }
  return ['combobox', 'textbox', 'searchbox'].includes(target.getAttribute('role') ?? '');
}

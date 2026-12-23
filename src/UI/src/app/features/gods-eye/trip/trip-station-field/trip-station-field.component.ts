import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import {
  MatAutocomplete,
  MatAutocompleteSelectedEvent,
  MatAutocompleteTrigger,
  MatOption,
} from '@angular/material/autocomplete';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { FORM_FIELD_DEFAULTS } from '../../../../core/config/form-field-defaults';
import { formatLocale } from '../../../../core/i18n/locale';
import type { TimetableStation } from '../../../../interfaces/timetable';
import { search, SearchEntry } from '../../../../shared/indicators/search';

/** A station as the field offers it: its place tells apart two of the same name. */
export interface StationChoice {
  readonly code: string;
  readonly name: string;
  readonly place: string;
}

/** One of the two stations of a trip: type a part of its name (or its place's), with or without diacritics, and choose. */
@Component({
  selector: 'lx-trip-station-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MatAutocomplete, MatAutocompleteTrigger, MatFormField, MatInput, MatLabel, MatOption],
  providers: [FORM_FIELD_DEFAULTS],
  template: `
    <mat-form-field subscriptSizing="dynamic">
      <mat-label>{{ label() }}</mat-label>
      <input
        #field
        matInput
        type="text"
        autocomplete="off"
        spellcheck="false"
        placeholder="Name of a station"
        i18n-placeholder="
          Placeholder of a station's field in the trip planner@@trainTrip.field.name"
        [matAutocomplete]="auto"
        (input)="query.set(field.value)"
        (focus)="field.select()"
        (blur)="onBlur()"
      />
      <mat-autocomplete
        #auto="matAutocomplete"
        autoActiveFirstOption
        [displayWith]="nameOf"
        (optionSelected)="onSelected($event)"
        (closed)="restore()"
      >
        @for (s of found(); track s.code) {
          <mat-option [value]="s.code">
            {{ s.name }} <span class="lx-muted lx-option-detail">{{ s.place }}</span>
          </mat-option>
        } @empty {
          @if (query()?.trim()) {
            <mat-option
              disabled
              i18n="No station has the typed name in the trip planner@@trainTrip.field.none"
              >No station of the timetable has this name</mat-option
            >
          }
        }
      </mat-autocomplete>
    </mat-form-field>
  `,
  styles: `
    :host,
    mat-form-field {
      display: block;
      width: 100%;
    }
  `,
})
export class TripStationFieldComponent {
  readonly label = input.required<string>();
  readonly station = input.required<TimetableStation | null>();
  readonly entries = input.required<readonly SearchEntry<StationChoice>[]>();
  readonly chosen = output<string>();

  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');
  private readonly trigger = viewChild.required(MatAutocompleteTrigger);
  private readonly collator = new Intl.Collator(formatLocale());

  /** What is typed; null while the field shows the chosen station. */
  protected readonly query = signal<string | null>(null);
  protected readonly found = computed(
    () => search(this.entries(), this.query() ?? '', undefined, this.collator).items,
  );
  protected readonly nameOf = (code: string | null): string =>
    this.entries().find((e) => e.item.code === code)?.name ?? code ?? '';

  constructor() {
    // The field shows the station chosen, whoever chose it: the reader here, the swap button or a link.
    effect(() => {
      const name = this.station()?.name ?? '';
      if (this.query() === null) {
        this.field().nativeElement.value = name;
      }
    });
  }

  protected onSelected(event: MatAutocompleteSelectedEvent): void {
    this.query.set(null);
    this.chosen.emit(event.option.value as string);
  }

  /** With the list open, a click on an option takes the focus first: the list closes, then `closed` restores. */
  protected onBlur(): void {
    if (!this.trigger().panelOpen) {
      this.restore();
    }
  }

  /** Typed but not chosen: the field goes back to the station it had. */
  protected restore(): void {
    this.query.set(null);
    this.field().nativeElement.value = this.station()?.name ?? '';
  }
}

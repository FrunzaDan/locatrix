# ADR 0137: A whole day of scheduled trains, played on request

- Status: Accepted (owner, 2026-12-27)
- Builds on: ADR-0051 (scheduled trains), ADR-0074 (one clock, the timeline), ADR-0115 (a card gives the clock back)

## Context

The clock played at ×60 or ×300: a day took 24 or 5 minutes, and went on into the next. Seeing the day meant setting the trains, the
time, the speed and the map by hand.

## Decision

1. **One button, "Play the whole day"**: the trains on, the whole country framed, the clock from 00:00 of the date shown to its end, at
   ×900 (96 seconds). It is under the trains' switch while they are off, beside the timeline's clock once they are on, and in the
   command box ("trains day"). ×900 is also a speed of the clock.
2. The timeline shows the time, the trains under way, Pause and "Stop the day", and keeps "Scheduled, not live".
3. **Stopping puts the clock and the switch back** as a followed train's card does (`follow/clock-loan.ts`, one loan for both), unless
   the reader has set them meanwhile. A train followed from a card ends the day; closing that card gives back what was there first.
4. **It never plays by itself**, from a link neither. `?trains=1` opens the map with the button beside the clock.
5. **Reduced motion: steps of one hour** instead of play, each said with its time and number of trains.
6. **The work is bounded**: the trains move at most 15 times a second (a minute of the timetable each at ×900, about a pixel on a map
   of the country), so a day is at most about 1,440 redraws on any screen, fewer on a slow phone. One step covers at most a quarter of a
   second, so a page that was hidden goes on where it was.

## Consequences

- While the day is on, the address carries `trains=1` and, when paused, the date and time shown: a copied link opens that moment, not
  the play.
- On a phone the layer panel and the open card close, as they cover the map and the clock.

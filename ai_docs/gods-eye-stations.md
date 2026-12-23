# God's Eye: railway stations (ADR-0113)

## What it is

The card of a railway station on the map also shows its next scheduled trains and, on request, the stations reached from it by
train within 1, 2 and 3 hours. From the published timetable only (`timetables/<CC>.json`). Clock, trains, follow:
[gods-eye-time](gods-eye-time.md).

## Key files (`src/UI/src/app/`)

- `shared/timetable/station-calls.ts` (next departures and arrivals), `shared/timetable/train-reach.ts` (the connection scan,
  `MIN_CHANGE_SECONDS`, `REACH_HOURS`), `shared/timetable/timetable-days.ts` (calendars).
- `features/gods-eye/station/`: `gods-eye-station.service.ts` (state, link, following), `station-map.ts` (layers, colours),
  `station-board/`, `station-reach/`, `train-calls/` (the rows, also used by the dossier's "Show departures").

## How it works

- A station is the selected feature of a point overlay that shows trains (`thingIcon('rail')`) and has a `code` property; the code
  is looked up in the timetable. No overlay id in the code. The first one selected loads the timetable.
- Board: `nextCalls` on the clock's date from its minute. A stop's time past 86,400 belongs to the run of the day before, so
  that day's calendar is asked. After the day's last train come the next days', each with its date.
- A row calls `followTrain`: the trains are switched on, the clock moves to the train's start if it has not left yet, and
  `GodsEyeFollow` takes over. The station stays selected, so its card is back when the train's is closed.
- Reach: every ride between two stops in the three hours, in the order they leave, taken once. Arrivals are kept per number of
  trains, so of equal arrivals the way with fewer trains wins. About 2 ms (14 ms the first time) on 1,912 trains.
- It follows the clock, but holds while the clock plays. Its layer shows only with the station's card, where its legend is.
- Link: `feature=<overlay>/<id>` is the station, `reach=1`, `way=<station code>`; `tdate` and `ttime` are written for a selected
  station too. Not `from=`: the value view has it.
- The card sets the date and time itself where the timeline bar does not (trains and transit off, or a phone).

## Gotchas

- Colours: sooner is greener, three hours yellow, never red (ADR-0113, 5).
- No walking: stations of one city are apart (București Nord Gr. A and Gr. B too).
- The 5 minutes for a change are an assumption: the panel must keep saying so.

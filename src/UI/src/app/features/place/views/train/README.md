# "By train to work" (view `train-to-work`, ADR-0104)

Direct trains of one day from a locality to localities with many jobs for their size, or clearly more than here, and the
trains back. Top of the Transport tab, only at the finest level (`FINEST_LEVEL_VIEWS` in `../place-views.ts`) and only
where the first figure counts a station.

- `place-train.component.ts`: the card. `@defer (on viewport)`: the timetable (`timetables/<CC>.json`, about 260 kB
  gzipped) and the jobs dataset (about 20 kB) load only when the card is on screen.
- `train-times.component.*`: loads both files, the day, the table (two columns, readable at 360 px), the notes.
- `train-to-work.ts`: pure calculations. `shared/timetable/timetable-days.ts`: days and times, shared with God's Eye.

Content (`Countries/<CC>/Content/views/train-to-work.json`), figures by id:

- `stations` (first; `number` 1), `jobs` (`number`: enough by itself), `jobs-more` (`number`: this much above here).
- `there` / `back`: `from` and `to` are hours (arrival there, departure back), `number` the longest ride in minutes.
- Text `note` of any figure is listed under "How we choose…". A missing setting hides the view.

Rules:

- A place is listed with at least one train there and one back; most trains first, then the shortest ride; five at most.
  A place with no train back is only named. A place without a published jobs value is never listed.
- A train is shown once per place, at the station where most trains of the timetable stop: a town's main station, not its
  first halt.
- First day: the first Monday to Friday from today with at least 97 % of the trains of the busiest of the next ten, so a
  public holiday is passed over without a list of holidays.
- A train that started the day before counts on the day it is boarded. Two numbers with the same stations and times are one.

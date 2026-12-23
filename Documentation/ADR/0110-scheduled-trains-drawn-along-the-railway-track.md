# ADR 0110: Scheduled trains drawn along the railway track

- Status: accepted (owner, 2026-12-23)
- Changes: ADR-0051 (its rule "never the track: no OpenStreetMap line is used")
- Builds on: ADR-0018 (ODbL files apart), ADR-0038 and ADR-0071 (kept steps, cached extracts), ADR-0070 (additive fields)

## Context

Scheduled trains crossed the map on straight lines between their stops, over mountains and far from any railway. The timetables hold
more than the stops: every timing point a train passes and the metres of railway to the next one. The OpenStreetMap extract with the
tracks is already stored for other layers.

## Options

- Straight lines, as before: honest, but reads as a wrong place.
- The shortest track between two stops, unchecked: a guess where lines meet or run side by side.
- **The shortest track through the timetable's own points, checked by its metres** (chosen).

## Decision

1. **The route is the timetable's.** Each way between two passenger stops is routed over the points the train passes, on tracks in use
   that share nodes. A train never turns back between two points, and avoids sidings and yards where a running line exists.
2. **A misplaced station is put right for the route only.** The positions file has some stations kilometres off along the line: the
   track is too short on one side and as much too long on the other. Such a station is taken where OpenStreetMap has one of the same
   name, else where the metres on both sides put it, and only when all its stretches together come at least 400 m closer to the
   timetable. A station both maps have at one place (within 300 m) stays. 203 points moved. Where OpenStreetMap has the name, those
   placed by it had been up to 6.6 km off.
3. **The published length decides.** A leg is published when its track differs from the timetable by at most 300 m or 1%: a station is
   a point on the map and a few hundred metres of platforms on the ground. Up to 500 m is accepted between two stations both maps agree
   on, when the leg agrees together with those beside it: the timetable then gives some metres to the wrong side of a halt. Of the
   2,328 ways with a track, half differ by less than 66 m, 90% by less than 260 m, 95% by less than 380 m.
4. **What fails is absent**, listed in the build report with both lengths, and drawn as the straight line it was. Never a filler.
5. **One leg for both directions**, `timetables/<CC>.tracks.json`, a separate ODbL file. A leg that is not the usual way of its two
   stations names its `trains`. Lines keep within 2 m of the track and share their points, so two trains on one track draw one line.
6. **Passing times.** A train also carries `passes`, the points it goes through with their planned times, and a leg their place on its
   line (`via`). Both are optional. A train with a missing time or times that go back has no `passes`.
7. **The published positions stay the source's.** A station 500 m or more from its place on the track is marked `positionSuspect` in the
   timetable and listed with its distance: beyond that it is further off than any of its platforms.
8. **Trains per line** (`ro-rail-traffic`, ODbL) counts the same trains by the same rule as `ro-rail-service`: each train's share of the
   timetable's Monday–Friday dates, both directions together, on every piece between two timing points. Rails that several pieces share
   are drawn once with the sum. Classes from yellow (few) to dark green (many): no better side (ADR-0095).

It stays what the timetable plans: never a live position, a delay or "on time" (ADR-0051).

## On the map

- The file is read once the trains are first switched on, after the timetable and never before a train can be drawn. Without it, or made
  for another version of the timetable, trains run on straight lines as before (ADR-0051).
- A train is on its leg's line at the share of the line's own length, with an even speed from one timed point to the next: the stops,
  and the points it passes where the leg's `via` has them. Its arrow follows the track around it.
- At a stop it stands where its track ends, and a straight line starts there too, because the source has some stations kilometres off;
  the station's own position counts only where no track is known on either side. Tracks that end some metres apart are joined during the
  stay, so a train never jumps.
- The dashed line is the leg. Rails that several trains or legs share are drawn once: dashes over dashes would look like a full line.
  The lines are built again only when a train leaves for another leg, not on every tick.
- Texts say "as mapped in OpenStreetMap", "as if its speed were even" and "not live". OpenStreetMap is credited on the map and in every
  list of sources of the page while the tracks are shown.

## Consequences

- 2,195 of 2,289 pairs of consecutive stops have a track: 96.8% of the runs between two stops. No published leg is both over 500 m and
  over 5% off; the three over 500 m are longer than 75 km. The fastest leg needs 128 km/h.
- 94 ways fail the length check and 3 have no track (two over the Danube, and Timișoara Nord – Săcălaz). In some
  the track is right and the timetable's metres are not; they are left out all the same.
- The tracks are 1.9 MB, 319 kB gzipped. `passes` take the timetable from 2.0 to 2.4 MB (259 to 361 kB gzipped), within ADR-0051's limit.
- Of two tracks side by side one is drawn, not necessarily the one the train takes.
- A new extract or timetable is routed again by itself; the numbers above are from the 2026-27 timetables and the extract of 2026-12-01.

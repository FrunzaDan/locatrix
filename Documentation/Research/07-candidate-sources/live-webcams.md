# Live webcams in Romania — research, 2026-12-04

Group for every source: **D (live only)**. Research only; no keys, no forms, no contact. Page-reading was done through
WebFetch (a summarising fetcher), so quotes are as returned by it; re-read the primary page before relying on a clause.

## Sources

| Source | Link status | Publisher / what | Cams in RO (sample) | Access, key | Embed / hotlink | Terms (quote + URL) | Location | Verdict |
|---|---|---|---|---|---|---|---|---|
| Windy Webcams API v3 | https://api.windy.com/webcams/docs works (2026-12-04) | Windy.com; aggregator of operator-registered cams | Not verified (no count found; cams exist in Bucharest, Brașov, Sinaia, Predeal, Poiana Brașov via windy.com/webcams/<id> pages). Windy forum says Romanian sources are incomplete | REST API, key required (`x-windy-api-key` header), country filter supported. Free tier "FREE"; Professional "9 990 € / year" (https://api.windy.com/webcams/). | Free: link to windy.com and embed the timelapse player; image URLs signed, expire (docs say "10 minutes", pricing page says 15 min; both seen), expired = HTTP 401; docs advise re-calling the API on each page load. So hotlink only via API-issued URLs, never stored | https://api.windy.com/webcams/terms: "Mention us. Add our courtesy to the context of the displayed webcams." Example "Webcams provided by Windy.com"; "Link every image with us."; "Use images only with URLs provided by the API."; "Do not sretch images." Free listing offset max 1,000; full list in one call only Professional | API returns lat/lon per cam (not seen directly; not verified) | **maybe** — the only cleanly licensed discovery API, but image URLs live 10-15 min so a static build cannot publish images; it can publish the cam list (id, name, coords) and the browser must fetch fresh URLs, which needs the key in the browser (exposed) or a backend. Commercial-use clause not found: not verified |
| Windy webcam user terms | https://account.windy.com/agreements/webcams-terms-of-use works | Windy (the consumer service, not the API) | n/a | n/a | "Redistribution of any part of the Services or included data, such as the Transmitted Content" banned; "may not use the Transmitted Content for other than their own internal purposes" | same URL | n/a | Do not rely on these for the API; the API has separate terms |
| webcamromania.ro | https://webcamromania.ro works | IPCCTV S.R.L. (Suceava); directory, partners incl. ski resorts, hotels | Category counts on the page: churches 416, cities 143, ski slopes 137, mountain 38, sea 31, fauna 12, lake 10, Danube Delta 10, resorts 9, highways 1, airfields 1 (categories may overlap; no total) | No API, no key; scrape only | Not mentioned. Cams belong to partners | Terms page exists (Termeni și condiții); text not read: not verified | None on the page | **no** — no API, unclear rights, scraping a commercial directory; best used as a lead list to ask owners (we do not contact) |
| FreeCam.ro airfields | https://freecam.ro/en/airfields works | 360 Services SRL, Târgu Mureș | 17 locations (airfields) | No API on the page; WebP thumbnails at /thumb/640/ | Not mentioned | "Copyright 2026 Freecam.ro. All rights reserved."; "the live images are for guidance only" | Map per page, no coordinates seen | **no** — all rights reserved, no API. Link out only |
| AllTrafficCams, RO borders | https://alltrafficcams.com/live/webcams/romania/border-crossings/ works | Third-party aggregator of border police cams | 1 live cam found (Vatin - Moravita); other crossings listed without cam links | None | Not mentioned | "© 2019 AllTrafficCams.com"; no terms seen | No coordinates (some street addresses) | **no** — one cam, no terms |
| SkylineWebcams RO | https://www.skylinewebcams.com/en/webcam/romania.html works | Commercial aggregator | Title says 36, 19 listed | None | No embed offered; stills at cdn.skylinewebcams.com | Terms text not read: not verified | None | **no** — commercial, no API |
| CNAIR / DRDP road cams | https://www.cnadnr.ro (not fetched this pass); web search 2026-12-04 found no public live road-camera feed | CNAIR | 0 public live feeds found. News: 110 toll-enforcement cameras, 400 e-SIGUR radar cameras tendered Jan 2026 (not public images) | n/a | n/a | n/a | n/a | **no** — enforcement cams are not published; DRDP Bucharest traffic centre mentioned in press, not verified |
| ANM (meteoromania.ro) cams | not checked | ANM | not verified | not verified | not verified | not verified | not verified | not verified |
| Ski resorts, city halls, YouTube live | not checked individually | Many; some listed on Windy | not verified | YouTube Data API needs a key and has its own terms; not read | not verified | not verified | not verified | **maybe**, later: only if the operator publishes an embed or an explicit open licence |
| Insecam-type aggregators | not visited | Unsecured private cameras | — | — | — | — | — | **forbidden** — private cams, no consent, GDPR; never touch |

## Privacy (GDPR) — my reading, not legal advice
- Public-space cams showing people or number plates can process personal data. Locatrix would only link or embed the
  operator's own stream/image unmodified, never store frames, and credit the operator; the operator stays controller.
- Prefer cams of landscape, weather, ski slopes, harbours; skip cams with legible faces/plates at close range.
- Never include private or unsecured cams (Insecam-type), or cams whose owner did not register them with a platform.

## Design (in words)
1. **Discovery step (build time)**: query Windy Webcams API by country=RO (paged, offset limit 1,000 on free), keep id, title,
   coordinates, operator, windy.com page URL, category. Join to SIRUTA by point-in-polygon on the UAT boundaries already in
   the pipeline. Nothing hard-coded: the list comes from the API; any later source plugs in through the same candidate shape
   (id, coords, page URL, image/stream URL or "player only", licence, credit).
2. **Health check (build time)**: for each candidate, request the image: HTTP status 200, content-type image/*, and
   freshness = Last-Modified or ETag change versus a second request some minutes later (cams whose image never changes in
   24 h are "stale"); HLS: manifest reachable and media sequence advancing; YouTube: embeddable and live flag. Drop failures;
   record `lastChecked` and the reason for each drop in the build report (rule: never drop silently).
3. **Publish**: only the working ones, as a point overlay with coordinates, credit ("Webcams provided by Windy.com" plus the
   operator), a link to the source page, and `lastChecked`. No image URL is published for Windy (tokens expire in 10-15 min).
4. **Browser**: on opening a cam, re-fetch fresh image (Windy requires a key at that moment) and check load success plus
   image age; if it fails or is older than a threshold, hide it (fallback: hide, not an error tile). Show "checked at HH:MM".
5. **Open point**: a free-tier key in browser code is public. Either accept the key as exposed (terms not read on this), or wait
   for the M2 backend to proxy. Needs an ADR. Because Windy's tokens expire, the build-time check proves liveness only at
   build time, hence the browser re-check.

## Recommendations
1. **Windy Webcams API (free)**: first step, read the full terms at https://account.windy.com/agreements (API-specific)
   and check commercial use, key-in-browser and caching, then in a scratch run count RO cams with a key (needs the owner to
   create a key; I did not).
2. **Ski resorts / city halls / airfield operators with embeddable streams or open licence**: list them from Windy's own RO
   cams (operator field) and check each operator's terms; do not scrape directories.
3. **Skip** webcamromania.ro, FreeCam, SkylineWebcams, AllTrafficCams for data; at most "see more" links. Road cams: no
   public feed; revisit if CESTRIN/CNAIR publish one.

## Not verified
- Windy RO cam count, response fields (coordinates, operator), exact free-tier rate limits, commercial-use and caching clauses,
  whether a key may sit in front-end code, 10 vs 15 min token lifetime (docs and pricing page disagree).
- Terms text of webcamromania.ro, FreeCam.ro, SkylineWebcams; ANM, CNAIR/DRDP, city halls, ski resorts, YouTube streams.
- Whether Windy listings in RO are currently alive (no health check run; no key used).

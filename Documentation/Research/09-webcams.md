# Webcam discovery in Romania — report for ADR-0052, 2026-12-05

Design only; no code, nothing published. Read by WebFetch (a summarising fetcher: quotes are as it returned them; re-read
the primary page before relying on a clause). Probes: one HEAD per host with a generic Locatrix User-Agent and an
`Origin` header, 2026-12-05. Builds on `07-candidate-sources/live-webcams.md`. Locatrix is non-commercial for now (O12);
no proxy and no key in the browser (O15, ADR-0050, ADR-0053).

## 1. Candidates

| Operator | Terms (quote, URL, read 2026-12-05) | Stable image URL | CORS (HEAD) | Key | Refresh | Display without storage | Credit |
|---|---|---|---|---|---|---|---|
| Windy Webcams API v3 | https://account.windy.com/agreements/windy-webcams-api-terms-of-use: "The User must not further redistribute the Content that they obtain via the API."; "is not allowed to publish any graphics displaying the Webcam images"; the key holder is "prohibited from publishing their API Key"; Free Version may carry advertising ("Blocking such advertising is considered a material breach"); no commercial-use or caching clause found. https://api.windy.com/webcams/terms: "Use images only with URLs provided by the API." | No: URLs come from the API and expire (10 or 15 min, docs disagree) | Not seen: `api.windy.com` answered 403 to a keyless HEAD with no CORS header | Yes, and it must stay secret | Image about 10 min stale at best | Only through API-issued URLs, shown at once, in the user's own application | "Webcams provided by windy.com", linked, plus a link on every image |
| webcamromania.ro (IPCCTV S.R.L.) | Terms page not read. No licence line found on the home page. | Unknown; cams belong to partners | Home page 200, no `Access-Control-Allow-Origin` | None, no API | Unknown | Not stated | None stated |
| SkylineWebcams | The terms URL tried (`/en/terms-conditions.html`) returned 404; terms not read. Home page sends `access-control-allow-origin: *`, but that is the HTML page, not an image (a header on a page does not prove an image is open). | No stable image (stills on a CDN, player pages) | `*` on HTML only; image host not probed | None, no API | Live video | Not stated; commercial site | Not offered |
| webcamtaxi.com | Page returned 403 to the fetcher; terms not read | Not known | Not probed | None | Live | Not stated | Not stated |
| FreeCam.ro (airfields) | "Copyright 2026 Freecam.ro. All rights reserved." (from 07) | Thumbnails at a fixed path (07) | Not probed | None | Not known | No | Not offered |
| CNAIR / Infotrafic / DRDP | `cnadnr.ro/ro/infotrafic` is 404; a search found infotrafic as text alerts only; the 10 000+ road cameras (and 400 e-SIGUR) are enforcement systems, not public feeds | None found | n/a | n/a | n/a | n/a | n/a |
| Municipalities (city halls) | Search found no open city-hall camera feed or open-data licence. Not checked town by town | Not found | Not probed | n/a | n/a | n/a | n/a |
| Ski resorts (Poiana Brașov etc.) and Salvamont | Search found no official resort or Salvamont feed; the resort cams appear only through Windy, SkylineWebcams, WebcamTaxi, skiresort.info | Not found | n/a | n/a | n/a | n/a | n/a |
| ANM (meteoromania.ro) | Home page 200, `no-store`, no CORS header. No camera page found; not verified | n/a | none | n/a | n/a | n/a | n/a |
| Insecam-type aggregators | Private cameras, no consent | — | — | — | — | — | Forbidden, never touch |

Not verified: Windy's RO cam count, its free-tier numeric limits, whether `api.windy.com` sends CORS on a keyed
call, every terms page marked "not read". No key was used and no cam image was requested.

## 2. ADR-0052's design against them
- **Build-time discovery and health check.** Windy is the only discovery API, but its terms forbid redistributing API
  content and publishing graphics of its images, and a key may not be published: a cam list (id, name, coordinates) in
  `catalog.live` or a published file is redistribution of API content, so even the list is doubtful until the owner reads
  the full agreement or Windy answers. The check proves liveness only at build time (tokens expire in minutes).
- **Browser re-check, thumbnails after a click.** Possible only where the image URL is stable and CORS-open (or an
  `<img>` without CORS, which can show but cannot be inspected for age). None found. An `<img>` hotlink to an operator's
  stable URL would work technically, but no operator states that it is allowed.
- **Operator credited, only working cams published, failures counted in the state text.** Fits any candidate that passes
  the rest; the credit wording above is only Windy's.
- **ADR-0050 allow-list (CORS open, no key, display without storage allowed, licence recorded): no candidate passes.**
  Windy needs a key and a proxy; the aggregators state no terms or reserve all rights; road, city and resort operators
  publish nothing usable. A webcam layer therefore waits for ADR-0053's proxy, and for Windy also for a clear reading of
  the redistribution clause. Until then the honest option is a "see webcams" link out to the operator page, with no
  image, no list and no data from Locatrix.
- **Privacy (07, my reading, not legal advice).** Show only landscape, weather, slopes, harbours; never private or
  unsecured cams; the operator stays controller; no frame is stored.

## 3. Owner questions (recommendation first)
1. Build any webcam layer now? **No** (nothing passes the allow-list; wait for the proxy).
2. Windy: read or ask Windy whether a cam list (id, name, coordinates, no images) may be published and whether the
   free version may be used by a non-commercial open site? **Recommended: the owner reads the full agreement; we do not
   contact them (rule); decide after the proxy exists.**
3. Meanwhile, link out only (a "Webcams near here" link to the operator or windy.com, no data from us)? **Yes**, if
   the owner wants a pointer; it adds no source terms beyond a link.
4. Credit wording per operator: **use each operator's own text** (Windy: "Webcams provided by windy.com", linked).
5. Accept the free tier's advertising clause? **Probably not compatible with a static site that cannot show ads;
   decide only if Windy is pursued.**
6. A key held by the proxy only (never the browser)? **Yes**, as ADR-0050 and O15 already say.

## 4. Implementation (a later wave, after the owner answers and ADR-0053)
1. A candidate shape `WebcamCandidate(id, coordinates, pageUrl, imageUrl?, operator, licence, credit)` and a source
   adapter per operator in a new module; each registered in `SourceRegistry` with its terms.
2. Build step: discover, join to SIRUTA by point in polygon, health check (status 200, `image/*`, changed since the
   second request), drop failures into the build report with counts and reasons; publish only working cams in
   `catalog.live[]` (kind `webcam`) with `lastChecked`.
3. Browser: layer off by default; on click, request the image through the proxy, check load and age, hide on failure;
   show "checked at HH:MM", the operator credit and link; a failed cam is counted in the layer's state text.
4. Tests: parsers on small real samples; e2e with a stubbed feed; no network in tests.

## Doc lines
- ADR-0052 "Implementation": "Wave 16 agent W wrote `Research/09-webcams.md`: no candidate passes the ADR-0050 allow-list; a layer waits for the proxy and the owner's reading of Windy's redistribution clause."
- Research README row: "09-webcams.md | Webcam operators in Romania, their terms and ADR-0052 tested | 2026-12-05".

# Webcams in Romania: operators and terms (for ADR-0052, 2026-12-04/05)

Read by WebFetch (a summarising fetcher: quotes are as it returned them; re-read the primary page before relying on a
clause). Probes: one HEAD per host with a generic User-Agent and an `Origin` header, 2026-12-05. No key was used and
no cam image requested. Rules: ADR-0050 allow-list (CORS open, no key, display without storage allowed, licence
recorded), ADR-0053 proxy.

## Result
**No operator passes the ADR-0050 allow-list, so no webcam layer is built.** Windy needs a key and a proxy, and its
terms forbid redistributing API content; aggregators state no terms or reserve all rights; road, city and resort
operators publish nothing usable. A layer waits for the proxy (ADR-0053) and the owner's reading of Windy's
redistribution clause. Until then the only option is a "see webcams" link out to the operator, with no data from
Locatrix.

## Operators

| Operator | Terms and facts (URL, read 2026-12-04/05) | Verdict |
|---|---|---|
| Windy Webcams API v3 | https://account.windy.com/agreements/windy-webcams-api-terms-of-use: "The User must not further redistribute the Content that they obtain via the API."; "is not allowed to publish any graphics displaying the Webcam images"; the key holder is "prohibited from publishing their API Key"; the free version may carry advertising ("Blocking such advertising is considered a material breach"). https://api.windy.com/webcams/terms: "Use images only with URLs provided by the API." Image URLs are signed and expire (10 or 15 min, docs disagree). Key in header `x-windy-api-key`; free tier, Professional "9 990 € / year". `api.windy.com` answered 403 to a keyless HEAD, no CORS header. Credit "Webcams provided by windy.com", linked, plus a link on every image. A cam list (id, name, coordinates) in a published file is itself API content | Proxy only, and only after the redistribution clause is settled |
| Windy consumer terms | https://account.windy.com/agreements/webcams-terms-of-use: "Redistribution of any part of the Services or included data … banned" | Not the API's terms |
| webcamromania.ro (IPCCTV S.R.L.) | Directory of partner cams (churches 416, cities 143, ski slopes 137 …); no API; terms page not read; home page 200 without CORS | No |
| SkylineWebcams | Commercial aggregator; terms URL 404; `access-control-allow-origin: *` on the HTML page only (not proof for images) | No |
| webcamtaxi.com | 403 to the fetcher; terms not read | No |
| FreeCam.ro (airfields, 360 Services SRL) | 17 airfields; "Copyright 2026 Freecam.ro. All rights reserved." | Link out only |
| AllTrafficCams (borders) | One live cam (Vatin–Moravița); "© 2019 AllTrafficCams.com" | No |
| CNAIR / DRDP road cameras | `cnadnr.ro/ro/infotrafic` 404; infotrafic is text alerts; the ~10,000 road and 400 e-SIGUR cameras are enforcement systems, not public feeds | None published |
| City halls, ski resorts, Salvamont, ANM | No open feed found by search (resort cams appear only through Windy, SkylineWebcams, WebcamTaxi, skiresort.info); ANM home page `no-store`, no CORS, no camera page found | None found |
| Insecam-type aggregators | Unsecured private cameras, no consent | **Forbidden**, never touch |

## Privacy (my reading, not legal advice)
Public-space cams can show people and number plates. Locatrix would only link to or show the operator's own image
unmodified, never store frames, and credit the operator (who stays controller). Only landscape, weather, slopes and
harbours; never private or unsecured cams.

**Not verified:** Windy's Romanian cam count and free-tier limits; CORS on a keyed Windy call; every terms page marked
"not read".

# ADR 0112: A story is its link

- Status: accepted (owner, 2026-12-23)
- Builds on: ADR-0043 (scenes), ADR-0063 (former ids), ADR-0075 (watch list), ADR-0095 (design standard)

## Context

A reader wants to show others several God's Eye views in order, with a few words about each. Scenes do this, but they are curated and
published with the catalog. The app has no server and no accounts, and every view is already fully described by its address.

## Options

- Stories stored on a server: needs accounts, moderation and deletion on request.
- A file to download and send: safe, but nobody opens it with one press.
- **The whole story in the link** (chosen): nothing is stored anywhere, and the reader who has the link has the story.

## Decision

1. **The story is the address's fragment**, `#story=<code>&step=<n>`: a browser does not send it to the web server. The code is the list
   of queries and captions, packed with the browser's own `CompressionStream` where it has one, else plain, as base64url.
2. **At most 12 views, 240 characters a caption, 8,000 characters a link.** At a limit the panel says so and copies nothing.
3. **A story link is untrusted input.** Only parameters God's Eye has are kept, with a limit on their length and on the unpacked size.
   Each step opens as a link from outside would, so the page's own parsers judge it. What is left out is said in the link notice.
4. **Captions are plain text**, shown in quotation marks, in a banner without the look of a scene, over the sentence that they are the
   words of the story's author, not Clar's. A story cannot open a scene, the table view or a watch list.
5. **The draft stays in this browser** (local storage, as the saved views). Opening somebody's story neither reads nor changes it, and
   the reader's own watch list stays.
6. **The first view is also in the link's query**: an old browser that cannot unpack the story still shows it.

## Consequences

- A link cannot be corrected or withdrawn once sent. Anyone who has it can read the captions; the panel says so.
- Figures are not in the link: a story shows the values published on the day it is opened, which can differ from what a caption says.
- A long link can be cut by a message app; the reader is then told that the story cannot be read.
- The page's own link writes must keep the fragment (`preserveFragment`).

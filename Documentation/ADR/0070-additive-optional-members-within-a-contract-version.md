# ADR-0070: Additive optional members within a released contract version

**Status:** Accepted (owner's go "do wave 22", 2026-12-07; proposed in wave 21). Builds on ADR-0063 and ADR-0065.

## Context
- Contract v4 is released (bundle `data-2026-12-07T05-09-48Z`), so it can no longer be amended as ADR-0065 did.
- A version bump per new list would widen every reader's window for a change old readers can ignore. A file per new
  kind of content would add requests and meet the same question next time.

## Decision
- A new member is allowed without a `schemaVersion` bump when it is optional and its absence means "none". Never a
  changed, renamed or removed member, one that changes another's meaning, or a new required member: those need a new
  version (ADR-0063).
- **Writer:** nullable or empty default, omitted when null (`WhenWritingNull`). **Schema:** not in `required`;
  `npm run schema:check` keeps published files valid. **Reader:** missing = none, never fails; unknown members ignored.
  **Release:** the release notes name the member.
- First use: `gaps` (Gaps tab examples, `GapsExample`) in `content/<CC>.examples.<lang>.json`, from
  `Countries/<CC>/Content/gaps.json`. The content step also refuses a sensitive or categorical indicator, a start at the
  latest period, and `from`/`change` without `catchUp`.

## Consequences
- Data with or without the member is valid v4. Every addition is listed in `ai_docs/artifact-contract.md`.

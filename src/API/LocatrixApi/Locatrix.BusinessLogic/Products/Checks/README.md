# Products/Checks: two-source checks

`ChecksStep` (ADR-0042) runs each pack's `ChecksFile` (`Countries/RO/checks.json`) over the published datasets it names
and writes `checks.json`, with one `info` issue (`two-source`) per finding. A finding never corrects a value. No
source of its own. Rules: `ai_docs/two-source-checks.md`.

Adding: one entry in the country's `checks.json` (schema `Core/Specs/checks.schema.json`). No code.

# Products/Checks: two-source checks

`ChecksStep` (ADR-0042) runs each pack's `ChecksFile` (`Countries/RO/checks.json`) over the published datasets it names
and writes `checks.json`, with one `info` issue (`two-source`) per finding. A finding never corrects a value. No
source of its own. Rules: `ai_docs/pipeline/two-source-checks.md`.

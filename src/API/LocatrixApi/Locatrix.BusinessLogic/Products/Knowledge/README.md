# Products/Knowledge: how the indicators connect

## What it is

The `knowledge` step (ADR-0100, `--only knowledge`): one file per country, `knowledge/<CC>.json`, with what its
indicators measure (concepts), how they connect (relations) and its themes. Names only: no value, no coefficient. No
source of its own. Rules: `ai_docs/pipeline/knowledge.md`.

## Files

- `ConceptMatcher`: patterns → concepts; what no pattern names inherits from its ratio's count or its whole.
- `RelationSources`: one entry per kind of relation. `KnowledgeChecks`: what may be published. `KnowledgeStep`: the step.
- `Countries/<CC>/Content/concepts.json` and `themes.json`; schemas in this folder.

## Adding to it

- A dataset: usually nothing. Read `knowledge.no-concept` in the build report; add a pattern when it is listed.
- A concept or a theme: an entry in the country's file. No code.
- A kind of relation: a constant in `KnowledgeRelationKinds`, an entry in `RelationSources.All`, words in the web app
  (`shared/knowledge/`); a web app without the words skips it.

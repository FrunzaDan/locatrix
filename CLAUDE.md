# Locatrix — Claude Instructions

## Mandatory: Read ai_docs before answering code questions

When asked anything about this codebase, **always read `ai_docs/index.md` first**, then only the notes the
task needs.

## Project context

- Full context: see `ai_docs/index.md` and `ai_docs/learning_approach.md`
- Build everything via `./build.sh`; build and run every check and test via `./build-test.sh` (repo root)
- Run the app via `./run.sh` in the repo root

## Non-negotiables (details in `ai_docs/index.md` → Gotchas / conventions)

- Never show invented numbers. Every value comes from a cited source through the pipeline.
- Never drop source problems silently. Report them in the build report.
- One colour standard (ADR-0095): a colour that stands for a value is dark red → red → orange → yellow → green → dark
  green (no better side: yellow low, green high, never red). No blue, teal, violet or pink ramps, no colour codes outside
  `palette.ts`. Sizes, corners and shadows only from the `--lx-*` tokens. If `colour-standard.spec.ts` or
  `design-scale.spec.ts` fails, fix the design; never widen their lists without the owner.
- No hard-coded country or geography in the web app. Use `APP_CONFIG` and the catalog.
- Backend is .NET 10 only (no Python). It is a modular monolith.
- Check the licence of every new dependency and data source before adding it.
- Don't claim something works until it has been built, tested and run.

## When documenting a new concept or changing how things work

Follow the protocol in `ai_docs/learning_approach.md`: update the matching ai_docs note (keep each concept
note at most ~60 lines) and, for architectural decisions, add an ADR in `Documentation/ADR/`.

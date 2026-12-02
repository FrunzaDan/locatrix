# Locatrix: agent instructions

Start with [ai_docs/index.md](ai_docs/index.md). It points to the short notes you need for the task at hand.
Read only the notes relevant to the task.

Non-negotiables (details in ai_docs/conventions.md):
- Never show invented numbers. Every value comes from a cited source through the pipeline.
- Never drop source problems silently. Report them in the build report.
- No hard-coded country or geography in the web app. Use `APP_CONFIG` and the catalog.
- Backend is .NET 10 only (no Python). It is a modular monolith.
- Check the licence of every new dependency and data source before adding it.
- Don't claim something works until it has been built, tested and run.

When you change how things work, update the matching ai_docs note (keep each under ~40 lines) and, for
architectural decisions, add an ADR in docs/architecture/adr/.

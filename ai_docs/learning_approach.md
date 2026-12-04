# Learning Approach

## How this knowledge base grows

- One short `.md` file per concept/feature in `ai_docs/`, linked from `index.md` (Documented Concepts).
- Each concept note stays under ~60 lines (split a note that grows past it): dense, AI-readable, no prose padding.
- Long-form material (decisions with sources) goes to `Documentation/` (ADR/, Research/, Roadmap/) and
  `ARCHITECTURE_AND_DESIGN.md`, not here.

## Session startup (mandatory)

1. Read `ai_docs/index.md` first to orient.
2. Check Documented Concepts for what is already written down; read the Glossary if a term is unclear.
3. Read only the concept notes the task needs before exploring source.

## Building and running

- `./build-test.sh` before saying a change works (`--skip-e2e`, `--skip-tests` for quicker loops); `./run.sh` to
  see it. See [build-and-run](build-and-run.md).
- Data changes: run the pipeline (`build --only <id>`) and check values by hand against the source.

## When something changes

1. Update the matching concept note (and `status.md` when a task is done or a known issue appears).
2. An architectural decision gets an ADR in `Documentation/ADR/` (Context → Options → Decision → Consequences)
   and a row in its README.
3. New terms go into the index Glossary.

## Doc file format

```
# <Concept Name>

## What it is
One sentence.

## Key files / paths
- `path/to/file` — role

## How it works
Bullet points.

## Gotchas / conventions
- Anything non-obvious
```

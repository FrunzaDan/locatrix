# Learning Approach

## How this knowledge base grows

- One short `.md` file per concept in `ai_docs/`, linked from `index.md` (Documented Concepts).
- Each note stays under ~60 lines: dense, AI-readable, no history ("wave N did …"), no repeating another note or what
  the code shows plainly. Link the one place a fact lives. Source defects live in module READMEs, not here.
- Long-form material (decisions, sources) goes to `Documentation/` (ADR/, Research/, Roadmap/) and
  `ARCHITECTURE_AND_DESIGN.md`.

## Session startup (mandatory)

1. Read `ai_docs/index.md` first.
2. Read only the concept notes the task needs before exploring source.

## When something changes

1. Update the matching note (and `status.md` when a task is done or a known issue appears).
2. An architectural decision gets an ADR in `Documentation/ADR/` (Context → Options → Decision → Consequences) and a
   row in its README.
3. New terms go into the index Glossary.
4. Before saying it works: `./build-test.sh` and `./run.sh` ([build-and-run](build-and-run.md)); data changes: `build
   --only <id>` and check values by hand against the source.

## Note format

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

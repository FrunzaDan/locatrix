# Pipeline sources (6): civic life and justice

## What it is

Index of the sensitive sources (ADR-0048): elections (`civic`), crime and justice counts (`justice`), MPs per county
(`representation/<CC>.json`). Sensitive indicators have no direction and no rank; values are never suppressed. No person
is named except MPs; nobody's age or birth date is published. Guardrails: identity x justice is never paired.

## Key files / paths

| Topic | Where |
|---|---|
| AEP elections, turnout, mayors' parties, voters by age and sex | [Aep](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Aep/README.md) |
| Deputies (cdep.ro) and senators (senat.ro), firewall, form posts | [Parliament](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Parliament/README.md) |
| Justice and crime matrices (TEMPO) | [Ins/Tempo defects](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Sources/Ins/Tempo/DEFECTS.md) |
| Place matching used by all of them | [Geography](../src/API/LocatrixApi/Locatrix.BusinessLogic/Countries/RO/Geography/README.md) |

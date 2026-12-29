---
title: Retired diagnostic codes
mode: reference
---

# Retired diagnostic codes

Retired numbers are absent from `DIAGNOSTIC_CODES`. TypeScript rejects a direct lookup such as `DIAGNOSTIC_CODES["BND07"]` under strict checking. A widened lookup returns `undefined`.

```ts
import { DIAGNOSTIC_CODES } from "@kensnzk/koyu/diagnostics";

DIAGNOSTIC_CODES["BND04"]; // "error"

const ledger = DIAGNOSTIC_CODES as Record<string, "error" | "warning" | undefined>;
ledger["BND07"]; // undefined — retired
```

## The list

| Retired | Severity then | What it said then | What says it now |
|---|---|---|---|
| BND07 | warning | These touch, but no boundary is declared | No replacement. In building mode a shared edge defaults to a wall. |
| ENV01 | warning | A hole in the envelope — a stretch of perimeter facing nothing | In building mode an uncovered perimeter run gets a default wall. An unnamed exterior now triggers [BND08](bnd.md#bnd08) (warning) |
| HGT03 | warning | The storey above has no `slab`, so the height check cannot run | [SUF03](suf.md) (warning) |
| HGT04 | warning | The ceiling height is unknown, so the height check cannot run | [SUF01](suf.md) (error) |
| HGT05 | warning | A space with a region whose level cannot be determined | [SUF02](suf.md) (error) |
| RUN04 | warning | No level above, so the run's shape cannot be generated | [SUF04](suf.md) (warning) |
| RUN06 | warning | The derived steps are cramped (a narrow going, or 2R+T outside the comfortable band) | `koyu.schematic.stair.proportion` (caution) |
| RUN07 | warning | The derived slope departs from the declaration or the usual band | `koyu.schematic.ramp.declared-slope` / `koyu.schematic.escalator.usual-slope` (caution) |
| RUN08 | warning | The run has a shape but no vertical boundary connecting the storeys | `koyu.schematic.run.disconnected` (caution) |
| SIT03 | error | The building escapes the site outline | `koyu.schematic.site.escape` (violation) |
| SIT05 | warning | The declared site area and the derived one disagree | `koyu.schematic.site.area` (caution) |

The `koyu.schematic.*` identifiers refer to [validation rules](../validate/index.md#the-ledger). Their levels are independent of diagnostic severity.

## Why the judgements left the core

[REF01](ref.md) identifies a missing reference. Former RUN06 evaluates stair proportions, so its replacement belongs to a [validation profile](../validate/index.md). A rule can change without changing the language.

```sh
koyu validate examples/tower/main.muro --profile koyu.profile.schematic-screen --as-of 2026-08-03
```

## Why sufficiency became one family

[HGT01 and HGT02](hgt.md) describe conflicting dimensions. [SUF](suf.md) covers missing inputs. The table records the severity changes for HGT04 and HGT05. Without a height or level, the affected solid cannot be derived.

## Undeclared contact between spaces {#bnd07-alone-has-no-replacement}

BND07 has no successor. A building derives walls at undeclared shared edges. In [spatial mode](../muro/mode.md) the contact stays unresolved. To test access, use [`doors`](../cli/doors.md) or [the access rules](../validate/access.md).

## Back to the index

See the [current diagnostic codes](index.md).

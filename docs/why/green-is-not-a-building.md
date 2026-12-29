---
title: What check and validate report
mode: explanation
---

# What check and validate report

Use [`check`](../reference/cli/check.md) to find contradictions in a building.
Use [`validate`](../reference/cli/validate.md) to assess it under a named profile
on a given date.

| | `check` | `validate` |
|---|---|---|
| Result | Structural diagnostics | Assessment with findings and outcomes |
| Fields | `code`, `severity` | `rule`, `level` |
| Severity or level | `error`, `warning` | `violation`, `caution` |
| Example | `BND04` for spaces that do not touch | `koyu.schematic.access.unreachable` for a space without an exit route |

## A sealed two-storey house

Save this example as `sealed.muro`. The stair connects the two storeys.
Both have exterior walls, but neither has an exterior door.

```muro
muro 1.5
grid X 0 3600
grid Y 0 4000
level L1 0 h:2400 slab:300
level L2 3000 h:2400 slab:300
space /L1/hall hall X1..X2 Y1..Y2
space /L2/bed bedroom X1..X2 Y1..Y2
space /out outside:1
boundary /L1/hall /out t:150
boundary /L2/bed /out t:150
boundary /L1/hall /L2/bed type:stair
```

`koyu check sealed.muro` reports a consistent building.

```text
✔ Consistent — 3 spaces / 3 boundaries
  Structural consistency only — architectural validity is what koyu validate says, separately
```

[`doors`](../reference/cli/doors.md) tests the route from the bedroom to the outside.

```sh
npx tsx src/cli.ts doors sealed.muro /L2/bed /out
```

```text
Cannot reach /out from /L2/bed
```

## Checking access {#judgement-is-said-by-a-different-command}

The schematic profile identifies the affected spaces.

```sh
npx tsx src/cli.ts validate sealed.muro --profile koyu.profile.schematic-screen --as-of 2026-08-03
```

```text
✖ [koyu.schematic.access.unreachable] sealed.muro:line 6: Cannot reach the exterior: /L1/hall (no passable boundary leads out — write a door)
✖ [koyu.schematic.access.unreachable] sealed.muro:line 7: Cannot reach the exterior: /L2/bed (no passable boundary leads out — write a door)
Validation — 2 violations / 0 cautions
```

<a id="what-green-does-and-does-not-guarantee"></a>
<a id="what-green-entitles-you-to-claim"></a>
<a id="an-empty-file-is-green-too"></a>

## Scope of a successful check

Even an empty file can pass. `check` verifies the [consistency of the
declarations](../reference/scope.md), including references and overlapping
regions in plan or section. It cannot establish that a design is complete.
In [spatial mode](../reference/muro/mode.md) some boundaries can remain unresolved.

<a id="why-split--the-quality-demanded-is-different"></a>
<a id="coarseness-in-practice"></a>
<a id="judgement-is-a-surface-that-grows"></a>

## Measurements and profile rules {#core-returns-numbers-judgement-draws-lines}

A [profile](../reference/validate/index.md) can change its criteria without
changing the meaning of a `.muro` file. For example, `runs` gives stair
dimensions and the profile evaluates their proportions. Check [assessment states](../reference/validate/index.md) before interpreting an empty list of findings. A rule can be inapplicable or lack a required input.

## Diagnostic and assessment JSON {#even-the-types-are-separate}

Use the [corner contact](../reference/diagnostics/reading.md#getting-the-code) for `b1.muro` and the [warning example](../reference/cli/validate.md#exit-codes) for `caution.muro`. The JSON excerpts omit directory prefixes and unrelated fields.

```sh
npx tsx src/cli.ts check b1.muro --json
```

```json
[
 {
  "code": "BND04",
  "severity": "error",
  "message": "The spaces do not touch, so no boundary can be derived: /L1/a | /L1/b",
  "line": 6,
  "file": "b1.muro",
  "path": [
   "/L1/a",
   "/L1/b"
  ]
 }
]
```

```sh
npx tsx src/cli.ts validate caution.muro --profile koyu.profile.schematic-screen --as-of 2026-08-03 --json
```

```json
{
 "schema": "koyu-assessment",
 "profile": { "id": "koyu.profile.schematic-screen", "revision": "1" },
 "findings": [
  {
   "rule": { "id": "koyu.schematic.daylight.unknown", "revision": "1" },
   "level": "caution",
   "outcome": {
    "id": "/L1/a",
    "status": "fail",
    "message": "Window area is not fully counted: /L1/a has a window without h: (write h: on it)"
   }
  }
 ],
 "summary": {
  "state": "complete",
  "rules": { "evaluated": 5, "notApplicable": 12, "indeterminate": 0, "error": 0 },
  "outcomes": { "pass": 4, "fail": 1, "indeterminate": 0 }
 }
}
```

<a id="next"></a>

**Related** · [Default boundaries](silence.md) · [Version guarantees](../reference/stability.md)

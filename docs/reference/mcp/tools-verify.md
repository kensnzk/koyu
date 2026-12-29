---
title: "MCP tools for consistency checks and assessments"
mode: reference
---

# MCP tools for consistency checks and assessments

[`check`](#check) returns diagnostics with `code` and `severity`.
[`validate`](#validate) reports findings with `rule` and `level` for the
selected profile and date. Check [subject outcomes](../validate/index.md#silence-is-not-a-pass)
for coverage.

## check

With a drawing entry the response is the [sheet check](../cli/sheet.md#inspect-without-writing)
including page names and review counts. The following applies to a building.

Pass only the required `file` after every edit. The building check composes the layers and returns structural diagnostics with source positions. For architectural assessment use [`validate`](#validate).

```text
{
 "ok": true,
 "spaces": 3,
 "boundaries": 3,
 "errors": [],
 "warnings": [],
 "diagnostics": []
}
```

| Field | Contents |
|---|---|
| `ok` | True if `errors` is empty, even with warnings |
| `spaces` | Space count after composition |
| `boundaries` | Boundary count after derivation |
| `errors`, `warnings` | Messages with positions, grouped by severity |
| `diagnostics` | Structured entries in scan order. Their count equals the combined counts above. |

There is no `--strict` flag. To stop on warnings, inspect `warnings.length`.

### Warnings and errors {#check-results}

```muro-warn
muro 1.5
name 警告
unit mm
grid X 0 3600 7200
grid Y 0 4500
level L1 0 h:2400
space /L1/a room X1..X2 Y1..Y2 name:居室A
space /L1/b room X2..X3 Y1..Y2 name:居室B
space /out name:外部 outside:1
boundary /L1/a /out
boundary /L1/b /out
```

```json
{
 "ok": true,
 "spaces": 3,
 "boundaries": 3,
 "errors": [],
 "warnings": [
  "<abs>/muro-warn.muro:line 6: Level L1 has no slab:, so not one floor is generated on this storey"
 ],
 "diagnostics": [
  {
   "code": "SUF03",
   "severity": "warning",
   "message": "Level L1 has no slab:, so not one floor is generated on this storey",
   "line": 6,
   "file": "<abs>/muro-warn.muro"
  }
 ]
}
```

`ok` stays `true`.

```muro-bad
muro 1.5
name 二重宣言
unit mm
grid X 0 3600 7200
grid Y 0 4500
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2 name:居室A
space /L1/b room X2..X3 Y1..Y2 name:居室B
space /out name:外部 outside:1
boundary /L1/a /L1/b t:120
boundary /L1/a /L1/b t:150
boundary /L1/a /out
boundary /L1/b /out
```

```json
{
 "ok": false,
 "spaces": 3,
 "boundaries": 4,
 "errors": [
  "<abs>/muro-bad.muro:line 11: Duplicate boundary: /L1/a | /L1/b (first seen at <abs>/muro-bad.muro:line 10)"
 ],
 "warnings": [],
 "diagnostics": [
  {
   "code": "BND02",
   "severity": "error",
   "message": "Duplicate boundary: /L1/a | /L1/b (first seen at <abs>/muro-bad.muro:line 10)",
   "line": 11,
   "file": "<abs>/muro-bad.muro",
   "path": [
    "/L1/a",
    "/L1/b"
   ],
   "related": [
    {
     "line": 10,
     "file": "<abs>/muro-bad.muro"
    }
   ]
  }
 ]
}
```

Use `diagnostics` for ordered results. Concatenating `errors` and `warnings` loses scan order when severities mix.

### The shape of a diagnostic

| Field | When it appears | Contents |
|---|---|---|
| `code` | always | Three letters plus two digits. Its value comes from the diagnostic ledger |
| `severity` | always | `"error"` or `"warning"` |
| `message` | always | The message alone. **No position prefix** |
| `line` | when the provenance is known | 1-based line number |
| `file` | when the provenance is known | Absolute path of the layer the declaration is in |
| `path` | when subject paths are available | An array of paths |
| `related` | when the diagnostic identifies related declarations | An array of `{line, file?}` locations |

Each [diagnostic code](../diagnostics/index.md) fixes its severity. Scan order is deterministic for the same model.

### Building and drawing input errors {#syntax-and-composition-errors-do-not-arrive-here}

If the server cannot read or compose a building, `check` returns `isError: true` with a message. For a recognized drawing entry, a syntax error can instead produce a preflight report with `ok: false` and an `errors` array.

```text
<abs>/bad.muro:line 8: The region has zero width
```

For this building error, [`koyu check --json`](../cli/check.md) returns a single `SYN01` diagnostic. The [MCP tool error](protocol.md) carries no `diagnostics` array.

### Example with no exit {#sealed}

A sealed building with no doors can pass `check`. The same input produces three violations under `validate`.

```muro-fail
muro 1.5
name 密封
unit mm
grid X 0 3600 7200
grid Y 0 4500
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2 name:居室A daylight:1
space /L1/b room X2..X3 Y1..Y2 name:居室B
space /out name:外部 outside:1
boundary /L1/a /out
boundary /L1/b /out
```

```json
{
 "ok": true,
 "spaces": 3,
 "boundaries": 3,
 "errors": [],
 "warnings": [],
 "diagnostics": []
}
```

## validate

Supply `file`, `profile` and `asOf`. The following examples use
`koyu.profile.schematic-screen` and `2026-08-03`. The caller specifies
the profile and date. Missing arguments cause a tool error.

The sealed building above returns an assessment report. Both report
excerpts on this page show the complete `summary` and every finding,
keeping only `rule`, `level` and `outcome.message` on each finding.

```json
{
 "summary": {
  "outcomes": {
   "fail": 3,
   "indeterminate": 0,
   "pass": 1
  },
  "rules": {
   "error": 0,
   "evaluated": 3,
   "indeterminate": 0,
   "notApplicable": 14
  },
  "state": "complete"
 },
 "findings": [
  {
   "rule": {
    "id": "koyu.schematic.daylight.ratio",
    "revision": "1"
   },
   "level": "violation",
   "outcome": {
    "message": "Insufficient daylight: /L1/a — effective window 0.00 m2 < required 2.31 m2 (1/7 of the 16.20 m2 floor)"
   }
  },
  {
   "rule": {
    "id": "koyu.schematic.access.unreachable",
    "revision": "1"
   },
   "level": "violation",
   "outcome": {
    "message": "Cannot reach the exterior: /L1/a (no passable boundary leads out — write a door)"
   }
  },
  {
   "rule": {
    "id": "koyu.schematic.access.unreachable",
    "revision": "1"
   },
   "level": "violation",
   "outcome": {
    "message": "Cannot reach the exterior: /L1/b (no passable boundary leads out — write a door)"
   }
  }
 ]
}
```

| Field | Contents |
|---|---|
| `schema` | Always `koyu-assessment` — the name of the shape, with no version: judgements are the face that does not freeze, and nothing reads this back |
| `profile` `ruleSets` | What was applied, with revisions — the grounds of the verdict |
| `model` | The language version, whether the composition is consistent, and its diagnostics |
| `context` | The context the call supplied, echoed back so the run can be reproduced |
| `analyses` | One result per analysis the profile reached, each carrying facts and no verdict |
| `rules` | One entry per rule, with its state: `evaluated` / `not-applicable` / `indeterminate` / `error` |
| `findings` | The `fail` outcomes projected out, each naming its rule, rule set and level |
| `summary` | Completion state and counts of rules and outcomes |

**No `ok` comes back.** This tool declares no overall pass or fail. Reading the report and deciding is the caller's job.

### Assessment states {#states}

| `summary.rules` | Meaning |
|---|---|
| `evaluated` | The rule returned outcomes for its subjects. Individual outcomes can be `indeterminate`. |
| `notApplicable` | Nothing in this building is the kind of thing the rule is about |
| `indeterminate` | The rule could not reach a verdict, for example because an input was missing |
| `error` | Rule execution failed |

Read `summary.state` even when `findings` is empty. An inconsistent model, an indeterminate or errored rule, or an indeterminate subject outcome makes the assessment `incomplete`. For each evaluated rule, inspect `evaluation.outcomes[].status`.

### The shape of a finding

| Field | Contents |
|---|---|
| `rule` `ruleSet` | Identities with revisions, so the finding can be traced to what produced it |
| `level` | `"violation"` (it was not met) or `"caution"` (it is suspect) |
| `outcome.id` | Identifier of this outcome within the rule |
| `outcome.status` | Always `"fail"` inside `findings` — passes stay in `rules` |
| `outcome.subjects` | The subjects involved, such as spaces, runs, boundaries or openings |
| `outcome.message` | The message alone; no position prefix |
| `outcome.evidence` | Evidence from analyses or rule comparisons, with source locations when available |

**`level` is an attribute of the rule.** The same rule never gets heavier or lighter with circumstance.

Violations and cautions mix freely in one response.

```muro-caution
muro 1.5
name 窓の高さ
unit mm
grid X 0 3600 7200
grid Y 0 4500
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2 name:居室A daylight:1
space /L1/b room X2..X3 Y1..Y2 name:居室B
space /out name:外部 outside:1
boundary /L1/a /L1/b t:120
  door w:780 h:2000
boundary /L1/a /out t:150
  window w:2600 edge:S name:腰窓
boundary /L1/b /out t:150
  door w:900 h:2100 edge:S name:玄関
```

The same report fields for the window example follow.

```json
{
 "summary": {
  "outcomes": {
   "fail": 2,
   "indeterminate": 0,
   "pass": 6
  },
  "rules": {
   "error": 0,
   "evaluated": 5,
   "indeterminate": 0,
   "notApplicable": 12
  },
  "state": "complete"
 },
 "findings": [
  {
   "rule": {
    "id": "koyu.schematic.daylight.ratio",
    "revision": "1"
   },
   "level": "violation",
   "outcome": {
    "message": "Insufficient daylight: /L1/a — effective window 0.00 m2 < required 2.31 m2 (1/7 of the 16.20 m2 floor)"
   }
  },
  {
   "rule": {
    "id": "koyu.schematic.daylight.unknown",
    "revision": "1"
   },
   "level": "caution",
   "outcome": {
    "message": "Window area is not fully counted: /L1/a has a window without h: (write h: on it)"
   }
  }
 ]
}
```

The window has no `h:`, so the effective window area could not be fully counted (`caution`), and what could be counted does not reach 1/7 (`violation`). **Both come out at once.**

The [validation rules](../validate/index.md) fix each finding level. The set of rules can change independently of the diagnostic codes. In CI, filter by rule identifier if adding an unrelated finding should leave the result unchanged.

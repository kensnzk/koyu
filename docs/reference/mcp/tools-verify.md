---
title: Verifying — check / validate
mode: reference
---

# Verifying — check / validate

The two you call after an edit. **They say different things.**

- [`check`](#check) — does what is written hold together as data. **The gatekeeper.**
- [`validate`](#validate) — report the outcomes of the selected profile for the given date. See [rule and subject states](../validate/index.md#silence-is-not-a-pass).

They differ down to the type. `check`'s diagnostics carry `{code, severity}`; `validate` returns an `AssessmentReport` whose findings carry `{rule, level}` around outcomes carrying `{status}`. The spellings differ and the two cannot be concatenated. **Do not claim the building works because `check` is green.**

Every piece of output on this page was obtained by actually running it. Absolute paths are shortened to `<abs>`.

---

## check

With a drawing entry the response is the [sheet check](../cli/sheet.md#inspect-without-writing)
including page names and review counts. The following applies to a building.

> The gatekeeper of the build: composes the layers and checks structural consistency. Errors and warnings carry layer:line. Call it after every edit. **This says nothing about architectural soundness** — that is the validate tool

`file` only, required. **Call it after every edit.**

### When it is green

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
| `ok` | Whether `errors` is empty. **`warnings` do not make `ok` false** |
| `spaces` | How many spaces after composition |
| `boundaries` | How many boundaries **after derivation** |
| `errors` `warnings` | Arrays of strings carrying their provenance |
| `diagnostics` | The structured diagnostics. **The same count as `errors` plus `warnings`.** The order is scan order, and `errors` / `warnings` are that list split in two by severity — so **never concatenate them and match by index** |

**If you want to stop on warnings, look yourself.** There is no flag here corresponding to the CLI's `--strict`. Read `warnings.length` and decide.

### When there are warnings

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

### When there are errors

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

**The strings in `errors` and the entries in `diagnostics` point at the same things.** The first is the human form with the position glued onto the front of the message; the second is the machine form. `errors` plus `warnings` has the same count as `diagnostics`, which comes out in scan order — so only when there are no warnings, as here, does the order of `errors` match the order of `diagnostics`. **An agent reads `diagnostics`.**

### The shape of a diagnostic

| Field | When it appears | Contents |
|---|---|---|
| `code` | always | Three letters plus two digits. Its value comes from the diagnostic ledger |
| `severity` | always | `"error"` or `"warning"` |
| `message` | always | The message alone. **No position prefix** |
| `line` | when the provenance is known | 1-based line number |
| `file` | when the provenance is known | Absolute path of the layer the declaration is in |
| `path` | when the subject is a space or zone | The subject paths |
| `related` | when the diagnostic has a counterpart | `{line, file}` for the other end |

**`severity` is an attribute of the code.** The same code is never an `error` sometimes and a `warning` other times. The table from a code to its cause and its fix is on [Diagnostic codes](../diagnostics/index.md).

**The order is scan order.** Nothing regroups them by code family. The same model always yields the same order.

### Building and drawing input errors {#syntax-and-composition-errors-do-not-arrive-here}

If the server cannot read or compose a building, `check` returns `isError: true` with a message. For a recognized drawing entry, a syntax error can instead produce a preflight report with `ok: false` and an `errors` array.

```text
<abs>/bad.muro:line 8: The region has zero width
```

For this building error, [`koyu check --json`](../cli/check.md) returns a single `SYN01` diagnostic. The [MCP tool error](protocol.md) carries no `diagnostics` array.

### What check does not say

`check` guarantees only that what is written holds together as data. **It has not looked at whether the building is usable.**

The default between touching spaces is a wall, and a wall is impassable without a door. So a building with no door written at all stays sealed and green.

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

Hand the same file to `validate` and three violations come out.

---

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
| `summary` | Counts derived from the above — never a verdict of its own |

**No `ok` comes back.** This tool declares no overall pass or fail. Reading the report and deciding is the caller's job.

### Silence is not a pass

The whole reason the report is this shape is that a bare list of failures cannot tell four different situations apart.

| `summary.rules` | Meaning |
|---|---|
| `evaluated` | The rule had subjects and reached a verdict on each |
| `notApplicable` | Nothing in this building is the kind of thing the rule is about |
| `indeterminate` | An input was missing, so no verdict was reached |
| `error` | The rule or its analysis failed to run |

`summary.state` is `complete` only when nothing was left indeterminate and nothing errored. **An agent that treats an empty `findings` as "the building is fine" without reading `summary.state` is reading it wrong.**

### The shape of a finding

| Field | Contents |
|---|---|
| `rule` `ruleSet` | Identities with revisions, so the finding can be traced to what produced it |
| `level` | `"violation"` (it was not met) or `"caution"` (it is suspect) |
| `outcome.id` | The subject this outcome is about |
| `outcome.status` | Always `"fail"` inside `findings` — passes stay in `rules` |
| `outcome.subjects` | The spaces, zones or runs concerned |
| `outcome.message` | The message alone; no position prefix |
| `outcome.evidence` | What the verdict rests on, each item naming the analysis and source line behind it |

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

### The rules that can come back

`level` is fixed per rule. The current identities, levels, grounds and fixes live in the
[validation rule ledger](../validate/index.md); this MCP page does not copy that changing list.

### This surface grows

**`validate`'s rules are not frozen.** Rules get added, and rules can be dropped. That is a different footing from `check`'s diagnostic codes, which are a frozen surface.

So if you gate CI on a finding count, either **accept going red when a rule is added**, or filter by rule name.

## See also

- [Writing — write_layer / new_uids](tools-write.md) — the `check` carried in a `write_layer` result
- [Asking — doors / light / site / plan_svg](tools-ask.md) — the surface that returns numbers, not verdicts
- [The protocol](protocol.md) — why a syntax error comes back as `isError`
- [Diagnostic codes](../diagnostics/index.md) — their causes and their fixes
- [Judgement — koyu validate](../validate/index.md) — the validation rule ledger
- [koyu check](../cli/check.md) — the CLI's `--json` and `--strict`

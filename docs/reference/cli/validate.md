---
title: koyu validate
mode: reference
---

# koyu validate

Runs the judgements that belong to architecture — daylight, reachability, envelope continuity, stair proportions, the site numbers. **It says, under a different name and a different type, what `koyu check` does not guarantee.**

## koyu validate arguments {#arguments}

```text
koyu validate <entry.muro> --profile <id> --as-of <YYYY-MM-DD> [--json]
```

Takes one entry path. **The profile and the date are required.** Neither is inferred from the filename, the locale, the environment or the clock: a judgement whose grounds were guessed cannot be reproduced, and one that quietly picked a default is worse than one that refused to start.

koyu ships one profile, `koyu.profile.schematic-screen`. It is design lint, not code compliance — see [the validation reference](../validate/index.md).

## koyu validate flags {#flags}

| Flag | Effect |
|---|---|
| `--profile <id>` | **Required.** Which rule profile to run. An unknown id is a usage error |
| `--as-of <YYYY-MM-DD>` | **Required.** The effective date the judgement is made against |
| `--json` | Writes the whole `AssessmentReport` to stdout as JSON |

## koyu validate output {#output}

When no finding is reported, read the accounting line before accepting the result.

```sh
npx tsx src/cli.ts validate examples/house/main.muro --profile koyu.profile.schematic-screen --as-of 2026-08-03
```

```text
✔ Nothing caught by validation (this is a judgement, not a guarantee about the composition)
  koyu.profile.schematic-screen@1 — 8 evaluated / 9 not applicable / 0 indeterminate / 0 error
```

The second line is the accounting. **A rule that never applied and a rule that could not run are not passes**, so they are counted separately rather than folded into the silence.

Otherwise each finding gets a line and a count follows. `✖` is a violation, `⚠` is a caution.

```sh
npx tsx src/cli.ts validate sealed.muro --profile koyu.profile.schematic-screen --as-of 2026-08-03
```

```text
✖ [koyu.schematic.daylight.ratio] <absolute path>/sealed.muro:line 7: Insufficient daylight: /L1/a — effective window 0.00 m2 < required 2.31 m2 (1/7 of the 16.20 m2 floor)
✖ [koyu.schematic.access.unreachable] <absolute path>/sealed.muro:line 7: Cannot reach the exterior: /L1/a (no passable boundary leads out — write a door)
✖ [koyu.schematic.access.unreachable] <absolute path>/sealed.muro:line 8: Cannot reach the exterior: /L1/b (no passable boundary leads out — write a door)
Validation — 3 violations / 0 cautions
  koyu.profile.schematic-screen@1 — 3 evaluated / 14 not applicable / 0 indeterminate / 0 error
```

The [sealed.muro input](ci.md#a-check-only-ci-quietly-stops-looking-at-the-judgement) is a file [`koyu check`](check.md) returns green for. The two commands look at different things.

Inside the square brackets is the rule name; what follows, `<resolved absolute path>:line <n>:`, is the provenance. Findings without a position carry no prefix.

## The shape of --json

`--json` writes the whole `AssessmentReport`, not a bare list. This excerpt uses `caution.muro` below and the same profile and date. The ellipses replace the analysis records, rules and evidence. The report names the profile and every rule set it applied, keeps one entry per rule with its state, and projects the failures into `findings`.

```json
{
 "analyses": [
  "…"
 ],
 "context": {
  "asOf": "2026-08-03",
  "schema": "koyu-context/1",
  "values": {}
 },
 "findings": [
  {
   "level": "caution",
   "outcome": {
    "evidence": [
     "…"
    ],
    "id": "/L1/a",
    "message": "Window area is not fully counted: /L1/a has a window without h: (write h: on it)",
    "status": "fail",
    "subjects": [
     {
      "kind": "space",
      "ref": "/L1/a"
     }
    ]
   },
   "rule": {
    "id": "koyu.schematic.daylight.unknown",
    "revision": "1"
   },
   "ruleSet": {
    "id": "koyu.ruleset.schematic-screen",
    "revision": "1"
   }
  }
 ],
 "model": {
  "diagnostics": [],
  "languageVersion": "1.5",
  "state": "consistent"
 },
 "profile": {
  "id": "koyu.profile.schematic-screen",
  "revision": "1"
 },
 "ruleSets": [
  {
   "id": "koyu.ruleset.schematic-screen",
   "revision": "1"
  }
 ],
 "rules": [
  "…"
 ],
 "schema": "koyu-assessment",
 "summary": {
  "outcomes": {
   "fail": 1,
   "indeterminate": 0,
   "pass": 4
  },
  "rules": {
   "error": 0,
   "evaluated": 5,
   "indeterminate": 0,
   "notApplicable": 12
  },
  "state": "complete"
 }
}
```

Read `rules[].state` before counting individual outcomes. A rule with
no relevant subjects is `not-applicable`. An evaluated rule can have
several outcomes. A failed outcome produces a finding with the rule's
level. A caution alone permits exit 0. A violation causes exit 1.

For example, the [spatial entry](../../howto/try-spatial-model.md) has
a consistent model but no architectural evaluation. The same command
returns exit 1, even with no findings.

```sh
koyu validate examples/spatial/main.muro --profile koyu.profile.schematic-screen --as-of 2026-08-03
```

```text
Spatial model — architectural assessment is not evaluated
  koyu.profile.schematic-screen@1 — 0 evaluated / 0 not applicable / 17 indeterminate / 0 error
  Incomplete — something could not be judged, which is not the same as passing
```

Use the finding's `outcome.evidence` to identify inputs and their
sources. Check `summary.state` and `model.state` as well as `findings`.
A complete assessment with no applicable subjects gives no evidence
about those absent subjects.

**`level` is an invariant property of the rule.** The same rule is never a violation one time and a caution another.

## The rules

See [validation rules](../validate/index.md) for the current rule identifiers, levels, conditions and examples, including [sliding leaf storage](../validate/openings.md).

Findings come out in rule-set declaration order, and within a rule in scan order.

## koyu validate exit codes {#exit-codes}

| Exit code | Meaning |
|---|---|
| 0 | The whole set ran and nothing was violated — **cautions alone still give 0** |
| 1 | A violation, an inconsistent model, a rule left indeterminate, or a rule that errored |
| 2 | A missing or unknown profile, a missing date, no file path, or malformed context |

**Being unable to judge is not passing.** A rule whose input was missing, or that failed to run, exits 1 rather than disappearing into the silence — that is the whole reason the summary distinguishes `indeterminate` and `error` from `not-applicable`.

Configuration problems exit 2, off the 0/1 axis, so no script can read "could not run" as "nothing was violated".

```sh
npx tsx src/cli.ts validate main.muro
```

```text
validate needs an explicit profile: --profile <id>
  koyu ships one: koyu.profile.schematic-screen
```

A file that could not be read exits 1, with a single `✖` on stderr. `--json` does not produce valid JSON on that path — the `SYN01` trick that `check --json` uses does not exist in `validate`.

Save this example as `caution.muro`. The east window has no height on the placement, type or detail. The profile reports one caution and the command exits 0.

```muro-caution
muro 1.5
grid X 0 4500
grid Y 0 3600
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2 daylight:1
space /out outside:1
boundary /L1/a /out t:120
  door w:900 edge:S
  window w:2400 h:1500 edge:N
  window w:1200 edge:E
```

```sh
npx tsx src/cli.ts validate caution.muro --profile koyu.profile.schematic-screen --as-of 2026-08-03
```

```text
⚠ [koyu.schematic.daylight.unknown] <absolute path>/caution.muro:line 5: Window area is not fully counted: /L1/a has a window without h: (write h: on it)
Validation — 0 violations / 1 caution
  koyu.profile.schematic-screen@1 — 5 evaluated / 12 not applicable / 0 indeterminate / 0 error
```

The exit code is 0. **To fail CI on cautions too, read `--json` and count them yourself.** There is no `validate` equivalent of `check --strict`.

## How it differs from check

| | `koyu check` | `koyu validate` |
|---|---|---|
| Returned type | `Diagnostic` | `AssessmentReport` |
| Name | `code` (`BND04` — three letters and two digits) | `rule` (`koyu.schematic.access.unreachable` — a namespaced id) |
| Weight | `severity`: `error` / `warning` | `level`: `violation` / `caution` |
| Population | The diagnostic ledger | The validation rule ledger |
| Grounds | none needed | a profile and a date, always explicit |
| What it guarantees | That what is written holds together as data | **Nothing — it is a judgement** |
| Nature of the surface | Frozen. Adding or removing moves the language version | Not frozen. May grow, may be discarded |

The field names differ, so the two arrays cannot be confused; try to concatenate them and the types fail. **Making it impossible to describe "check's green" and "validate's green" with the same words is the point of the split.**

Adding a judgement does not move the language version. The `validate` surface is allowed to be coarse, to cover one jurisdiction only, and to be imprecise — it is cheap because it is not frozen.

## See also

- [koyu check](check.md) — the structural-consistency gate
- [Validation rules](../validate/index.md) — thresholds and fixes
- [koyu light](light.md) — the daylight inputs as numbers (the 1/7 test lives here, not there)
- [koyu doors](doors.md) — checking reachability as a route
- [Gating CI](ci.md) — what a check-only CI stops looking at

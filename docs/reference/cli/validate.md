---
title: koyu validate
mode: reference
---

# koyu validate

Runs architectural rules under an explicit profile and date. The bundled `koyu.profile.schematic-screen` screens designs for issues such as access, daylight, door obstructions, stairs and site conditions. It does not certify code compliance.

## Usage and flags {#usage}

```text
koyu validate <entry.muro> --profile <id> --as-of <YYYY-MM-DD> [--json]
```

The filename, locale, environment and clock supply no defaults for the profile or date.

| Flag | Effect |
|---|---|
| `--profile <id>` or `-p <id>` | **Required.** Which rule profile to run. An unknown id is a usage error |
| `--as-of <YYYY-MM-DD>` | **Required.** The effective date the judgement is made against |
| `--json` | Writes the whole `AssessmentReport` to stdout as JSON |

## Output {#output}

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

The [sealed.muro input](ci.md#sealed) is a file [`koyu check`](check.md) returns green for. The two commands look at different things.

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

See [validation rules](../validate/index.md) for the current rule identifiers, levels, conditions and examples, including [sliding leaf storage](../validate/column.md#storage).

Findings come out in rule-set declaration order, and within a rule in scan order.

[`check`](check.md) returns diagnostics with `code` (for example `BND04`) and `severity`. The assessment report identifies each finding by `rule` (for example `koyu.schematic.access.unreachable`) and `level`. Rule revisions are independent of the [language version](../stability.md).

## Exit codes {#exit-codes}

| Exit code | Meaning |
|---|---|
| 0 | The whole set ran and nothing was violated — **cautions alone still give 0** |
| 1 | A violation, an inconsistent model, a rule left indeterminate, or a rule that errored |
| 2 | A missing or unknown profile, a missing date, no file path, or malformed context |

A rule with missing inputs (`indeterminate`) or a failure (`error`) affects the exit status. A rule with no applicable subjects (`not-applicable`) does not. Invalid configuration exits 2.

```sh
npx tsx src/cli.ts validate main.muro
```

```text
validate needs an explicit profile: --profile <id>
  koyu ships one: koyu.profile.schematic-screen
```

An unreadable file exits 1 with one `✖` on stderr. Even with `--json` this path produces no JSON. [`check --json`](check.md) has a separate SYN01 fallback.

Save this example as `caution.muro`. The east window lacks a height on the placement, type and detail.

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

The caution alone gives 0. To fail CI on cautions, count them in `--json`. There is no `validate --strict`.

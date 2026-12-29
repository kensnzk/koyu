---
title: koyu validate — architectural judgement
mode: reference
---

# koyu validate — architectural judgement

The schematic profile evaluates a building on the supplied date. It checks such conditions as daylight, stair dimensions, access and containment. [Spatial models](../muro/mode.md) return incomplete assessments.

```sh
koyu validate examples/tower/main.muro --profile koyu.profile.schematic-screen --as-of 2026-08-03
```

```text
✔ Nothing caught by validation (this is a judgement, not a guarantee about the composition)
```

Read the [assessment state](#silence-is-not-a-pass) before interpreting an empty findings list.

## Required profile and date {#nothing-runs-that-you-did-not-name}

Supply both the profile and the date. The CLI has no default profile and never substitutes the current date. API callers also pass a registry and a context.

```sh
koyu validate main.muro                                          # exit 2 — no profile
koyu validate main.muro --profile koyu.profile.schematic-screen  # exit 2 — no date
```

## Schematic profile scope {#this-pack-is-design-lint-not-code-compliance}

| Setting | Value |
|---|---|
| Rule set | `koyu.ruleset.schematic-screen@1` |
| Profile | `koyu.profile.schematic-screen@1` |
| Purpose | `design-lint` |
| Jurisdiction | None |

The screen does not resolve local laws, effective dates, use-class exceptions or administrative interpretations. External packs use the same [rule interface](../api/functions.md#validate).

## Diagnostic and finding fields {#the-two-greens-cannot-be-spoken-of-in-the-same-words}

[Structural diagnostics](../diagnostics/index.md) carry a `code` such as `BND04` and a `severity` (`error` or `warning`). An `AssessmentFinding` identifies a rule such as `{ id: "koyu.schematic.daylight.ratio", revision: "1" }` and a rule set. It carries the rule’s `level` (`violation` or `caution`) and a failed `RuleOutcome`. A rule keeps its level across models. See [both JSON formats](../../why/green-is-not-a-building.md#even-the-types-are-separate).

## Assessment states for rules and subjects {#silence-is-not-a-pass}

`summary.state` is `incomplete` for an inconsistent model, an indeterminate or errored rule, or an indeterminate subject outcome. Otherwise it is `complete`. An inapplicable rule alone leaves the report complete.

| rule state | meaning |
|---|---|
| `evaluated` | the rule returned outcomes for its subjects. Individual outcomes may be indeterminate |
| `not-applicable` | nothing in this building is the kind of thing the rule is about |
| `indeterminate` | an input was missing, so no verdict was reached |
| `error` | the rule or its analysis failed to run |

| outcome status | meaning |
|---|---|
| `pass` | this subject meets the rule |
| `fail` | it does not — this is what becomes a finding |
| `indeterminate` | this subject could not be decided |

In the [CLI examples](../cli/validate.md#output), the house has both evaluated and inapplicable rules. For an evaluated rule, read each subject's `status`. A caution can coexist with passes for other subjects. An empty `findings` array can also accompany an incomplete report, as in [spatial mode](../muro/mode.md#questions-and-assessment). The client decides whether to block a change on a caution. See [the CI example](../cli/ci.md).

## Levels and exit codes

| Result | `validate` exit code |
|---|---|
| Consistent model, complete assessment and no violation, including cautions alone | 0 |
| Violation, inconsistent model or incomplete assessment | 1 |
| Missing or unknown profile, missing date or malformed context | 2 |

`--json` preserves these exit codes. A `violation` is a failed requirement. A `caution` signals a concern such as an incomplete measurement. See [CLI examples](../cli/validate.md#exit-codes).

## The ledger

The rows follow the order the rule set declares them in. **That is not the order of the output within a chapter** — outcomes come out one scan unit at a time.

| rule | level | what it says |
|---|---|---|
| [`koyu.schematic.daylight.ratio`](daylight.md#daylight-ratio) | violation | effective window area is below one seventh of the floor area |
| [`koyu.schematic.daylight.unknown`](daylight.md#daylight-unknown) | caution | a window without a resolved height means the window area is not fully counted |
| [`koyu.schematic.stair.proportion`](runs.md#stair-proportion) | caution | the derived step is cramped (going under 240mm, or 2×riser+going outside 550–700mm) |
| [`koyu.schematic.ramp.declared-slope`](runs.md#ramp-declared-slope) | caution | the derived slope is steeper than the ramp's own declared `slope:` |
| [`koyu.schematic.escalator.usual-slope`](runs.md#escalator-usual-slope) | caution | the derived escalator pitch is outside the usual band |
| [`koyu.schematic.run.disconnected`](runs.md#run-disconnected) | caution | the vertical run has a shape but no vertical boundary joining the levels |
| [`koyu.schematic.access.unreachable`](access.md#access-unreachable) | violation | a space with a region cannot reach the outside |
| [`koyu.schematic.access.voidonly`](access.md#access-voidonly) | violation | the doors open only onto a void, where there is no floor |
| [`koyu.schematic.access.throughtenant`](access.md#access-throughtenant) | caution | escape from a stair necessarily passes through a tenancy |
| [`koyu.schematic.access.parking`](access.md#access-parking) | violation | a car cannot get out of the parking |
| [`koyu.schematic.access.backofhouse`](access.md#access-backofhouse) | caution | a vertical run is not reachable from a common corridor without crossing back-of-house |
| [`koyu.schematic.column.blocksdoor`](column.md#column-blocksdoor) | violation | a derived column overlaps a derived door |
| [`koyu.schematic.opening.storage-leaves-space`](column.md#opening-storage-leaves-space) | violation | a sliding leaf parks outside the space selected for its operation |
| [`koyu.schematic.opening.storage-overlaps-opening`](column.md#opening-storage-overlaps-opening) | violation | a parked sliding leaf covers another aperture on the same wall axis |
| [`koyu.schematic.site.escape`](site.md#site-escape) | violation | the building escapes the site outline |
| [`koyu.schematic.site.area`](site.md#site-area) | caution | the declared and derived site areas disagree |
| [`koyu.schematic.site.frontage`](site.md#site-frontage) | violation | the road frontage is under 2 m |

The chapters name **subjects, not jurisdictions**.

**A ramp and an escalator are two rules, not one.** They both leave a slope band, but one band is the limit the designer wrote in the file and the other is a custom this pack carries. Different grounds, so either can be revised without touching the other.

## The analyses

A rule never reads the model. It reads an **analysis** — a versioned computation that returns facts and no verdict at all.

| analysis | what it observes |
|---|---|
| `koyu.analysis.daylight@1` | floor area, effective window area, windows with no resolved height |
| `koyu.analysis.vertical-runs@1` | derived rise, run, tread, riser, slope, and whether a vertical boundary links the levels |
| `koyu.analysis.access@1` | which spaces reach the exterior, and by what route |
| `koyu.analysis.door-column-collisions@1` | derived door and column geometry, and where they intersect |
| `koyu.analysis.opening-operations@1` | placed sliding-leaf storage, its intended space, crossed spaces and covered apertures |
| `koyu.analysis.site@1` | site area, footprint, total floor, coverage, floor-area ratio, frontage, containment |

An artifact carries measurements, evidence pointing back at the line that produced them, and whatever input was missing. It carries no `pass`, no `fail` and no level. That separation is what lets somebody else's rule pack reuse koyu's arithmetic and draw its own line.

## Thresholds

The following [exported values](../api/functions.md#builtin) apply to this rule pack.

| constant | value | which rule reads it |
|---|---|---|
| `DAYLIGHT_AREA_EPSILON` | 1e-9 m² | [`daylight.ratio`](daylight.md#daylight-ratio) |
| `RAMP_SLOPE_EPSILON` | 1e-9 (ratio) | [`ramp.declared-slope`](runs.md#ramp-declared-slope) |
| `DAYLIGHT_DIVISOR` | 7 | [`daylight.ratio`](daylight.md#daylight-ratio) |
| `TREAD_MIN_MM` | 240mm | [`stair.proportion`](runs.md#stair-proportion) |
| `STEP_RULE_MM` | 550–700mm | [`stair.proportion`](runs.md#stair-proportion) |
| `ESCALATOR_SLOPE_BAND` | 1/2.3 – 1/1.4 | [`escalator.usual-slope`](runs.md#escalator-usual-slope) |
| `CAR_WIDTH_MIN` | 2400mm | [`access.parking`](access.md#access-parking) |
| `SITE_FRONTAGE_MIN_MM` | 2000mm | [`site.frontage`](site.md#site-frontage) |
| `SITE_AREA_TOLERANCE_M2` | ±0.05 m² | [`site.area`](site.md#site-area) |
| `SITE_CONTAINMENT_TOLERANCE_MM` | 1mm (on the line counts as inside) | [`site.escape`](site.md#site-escape) |

The 0.7 factor for covered semi-outdoor space enters the [daylight measurement](../cli/light.md).

## Calling validation

```sh
koyu validate <file.muro> --profile koyu.profile.schematic-screen --as-of 2026-08-03
koyu validate <file.muro> --profile … --as-of … --json    # the whole AssessmentReport as JSON
```

```ts
import { assess } from "@kensnzk/koyu/validate";
import { createSchematicRegistry, SCHEMATIC_PROFILE_ID } from "@kensnzk/koyu/validate/builtin";

const report = assess(model, {
  registry: createSchematicRegistry(),
  profile: SCHEMATIC_PROFILE_ID,
  context: { schema: "koyu-context/1", asOf: "2026-08-03", values: {} },
});

const violations = report.findings.filter((f) => f.level === "violation");
```

The [MCP tool](../mcp/tools-verify.md#validate) takes `profile` and `asOf`. A JSON finding includes the failed outcome. Follow `outcome.evidence` to the analysis and source locations. The excerpt omits that array.

```json
{
 "rule": { "id": "koyu.schematic.daylight.unknown", "revision": "1" },
 "ruleSet": { "id": "koyu.ruleset.schematic-screen", "revision": "1" },
 "level": "caution",
 "outcome": {
  "id": "/L1/a",
  "status": "fail",
  "subjects": [ { "kind": "space", "ref": "/L1/a" } ],
  "message": "Window area is not fully counted: /L1/a has a window without h: (write h: on it)"
 }
}
```

## Earlier diagnostic codes {#if-you-arrived-here-holding-a-retired-diagnostic-code}

Look up `RUN06`, `RUN07`, `RUN08`, `SIT03` and `SIT05` in the [replacement table](../diagnostics/retired.md#the-list).

## Rule versions {#this-surface-does-not-freeze}

Rules and thresholds can change independently of the [language version](../stability.md). Record the profile and component revisions with the result.

---
title: "Run koyu checks in CI"
mode: howto
---

# Run koyu checks in CI

Choose which results fail the build for each committed `.muro` entry.

## Compare check and validate {#sealed}

Check the composed model.

```sh
koyu check building/main.muro
```

Save this case as `sealed.muro`. Neither the shared wall nor the exterior walls have doors.

```muro
muro 2.1.0
name Sealed
unit mm
grid X 0 3600 7200
grid Y 0 4500
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2 name:Room-A daylight:1
space /L1/b room X2..X3 Y1..Y2 name:Room-B
space /out name:Outside outside:1
boundary /L1/a /out
boundary /L1/b /out
```

```sh
npx tsx src/cli.ts check sealed.muro
```

```text
✔ Consistent — 3 spaces / 3 boundaries
  Structural consistency only — architectural validity is what koyu validate says, separately
```

`check` exits 0. [`validate`](validate.md) exits 1 for insufficient window area and two unreachable rooms.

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

## Run a strict check and a pinned profile {#strict}

Pin the profile and effective date so changes to the assessment inputs appear in review.

```sh
koyu check    building/main.muro --strict || exit 1
koyu validate building/main.muro --profile koyu.profile.schematic-screen --as-of 2026-08-03
```

To try `--strict`, remove `slab:150` from `sealed.muro` and save it as `warn.muro`.

```sh
npx tsx src/cli.ts check warn.muro
```

```text
⚠ <absolute path>/warn.muro:line 6: Level L1 has no slab:, so not one floor is generated on this storey
✔ Consistent — 3 spaces / 3 boundaries (1 warning)
  Structural consistency only — architectural validity is what koyu validate says, separately
```

The warning leaves the exit status at 0. Adding `--strict` changes it to 1.

## Choose exit conditions {#exit}

| Build requirement | Command and exit conditions |
|---|---|
| Consistent declarations | [`check --strict`](check.md#exit-codes) fails on warnings as well as errors. |
| Complete assessment without violations | [`validate`](validate.md#exit-codes) also fails for an inconsistent model or incomplete assessment. |
| A specified route | [`doors`](doors.md#exit-codes) exits 1 for an unreachable target in building mode and 2 for unevaluated circulation in spatial mode. |
| Daylight ratio | [`light`](light.md#exit-codes) exits 0 after a successful measurement, even with no windows. It exits 2 in spatial mode. The schematic profile evaluates building spaces with a region and `daylight:1`. |
| Site or storey data | [`site`](site.md#exit-codes) and [`levels`](levels.md#exit-codes) exit 1 when the requested data is absent. |
| Unchanged model | [`diff`](diff.md#exit-codes) returns 0 for equal models, 1 for differences and 2 for invalid input or a missing argument. |
| Drawing output | Require [`plan`](plan.md#exit-codes) or [`axo`](axo.md#exit-codes) to write the drawing. |

Consult each linked command for input and usage failures. Successful reports from [`graph`](graph.md), [`stats`](stats.md), [`runs`](runs.md), [`layers`](layers.md) and [`json`](json.md) give no assessment.

Cautions alone leave `validate` at exit 0. To reject cautions too, use Bash with `pipefail` so an upstream error also fails the job.

```sh
set -o pipefail
koyu validate building/main.muro --profile koyu.profile.schematic-screen --as-of 2026-08-03 --json | node -e '
  const text = require("node:fs").readFileSync(0, "utf8");
  if (!text.trim()) throw Error("Missing assessment report");
  const r = JSON.parse(text);
  for (const x of r.findings) console.error(`${x.level} [${x.rule.id}] ${x.outcome.message}`);
  if (r.summary.state !== "complete") throw Error("Incomplete assessment");
  if (r.model.state !== "consistent" || r.findings.length) process.exit(1);
'
```

Check `summary.state` even when `findings` is empty. A [spatial model](../muro/mode.md) gives an incomplete assessment. Missing or invalid JSON also fails this job.

## Running several buildings

A shell `for` loop returns the last command’s status. Add `|| exit 1` to stop at the first failure.

```sh
for f in building/*/main.muro; do
  koyu check    "$f" --strict || exit 1
  koyu validate "$f" --profile koyu.profile.schematic-screen --as-of 2026-08-03 || exit 1
done
```

## In GitHub Actions

```yaml
name: koyu
on: [push, pull_request]
jobs:
  gate:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npm ci
      - run: |
          for f in building/*/main.muro; do
            npx koyu check    "$f" --strict || exit 1
            npx koyu validate "$f" --profile koyu.profile.schematic-screen --as-of 2026-08-03 || exit 1
          done
```

Node 22 or later is required.

## Getting the codes when it fails

Save the [corner contact](../diagnostics/reading.md#getting-the-code) as `bad.muro`. Add `--json` to include codes in the CI log.

```sh
koyu check bad.muro --json
```

```text
[
 {
  "code": "BND04",
  "severity": "error",
  "message": "The spaces do not touch, so no boundary can be derived: /L1/a | /L1/b",
  "line": 6,
  "file": "<absolute path>/bad.muro",
  "path": [
   "/L1/a",
   "/L1/b"
  ]
 }
]
```

If loading fails, `check --json` still gives valid JSON. Inspect the [input diagnostic](../diagnostics/syn.md).

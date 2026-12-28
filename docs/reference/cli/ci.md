---
title: Gating CI
mode: howto
---

# Gating CI

If your `.muro` files live in git, you can run koyu on every commit. What this page settles is **which command fails the build, at which exit code**.

## A check-only CI quietly stops looking at the judgement

This is the first thing anyone reaches for.

```sh
koyu check building/main.muro
```

**It is not enough.** What `check` guarantees stops at "what is written holds together as data". It says nothing about whether the building is usable.

Save this example as `sealed.muro`. The default wall between the rooms and both exterior walls have no doors.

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

`check` exits 0. [`koyu validate`](validate.md) finds a daylight violation and two unreachable rooms.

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

Exit 1. **Put only `check` in CI and those three findings are never seen by anyone.**

## Run the two together

The minimum gate is this.

```sh
koyu check    building/main.muro --strict || exit 1
koyu validate building/main.muro --profile koyu.profile.schematic-screen --as-of 2026-08-03
```

**The profile and the date are pinned in the CI script, not inferred.** That is what makes the run reproducible: the same commit judged next month judges the same way, and when a rule pack does start depending on an effective date, moving that date is a reviewable diff rather than a silent change of behaviour.

To try `--strict`, remove `slab:150` from `sealed.muro` and save the result as `warn.muro`.

```sh
npx tsx src/cli.ts check warn.muro
```

```text
⚠ <absolute path>/warn.muro:line 6: Level L1 has no slab:, so not one floor is generated on this storey
✔ Consistent — 3 spaces / 3 boundaries (1 warning)
  Structural consistency only — architectural validity is what koyu validate says, separately
```

The warning leaves the exit status at 0. Adding `--strict` changes it to 1.

## Which command fails at which exit code

| Command | 0 | 1 | 2 | Put it in CI? |
|---|---|---|---|---|
| [`check`](check.md) | No errors (nor warnings under `--strict`) | Errors / warnings under `--strict` / unreadable | Missing argument | **Always, with `--strict`** |
| [`validate`](validate.md) | Consistent model, complete assessment and no violations | Violation, inconsistent model, incomplete assessment or unreadable input | Missing argument or invalid profile or context | For architectural checks |
| [`doors`](doors.md) | Reachable | Unreachable or unreadable input | Missing argument or spatial model | When you want to protect one specific escape route |
| [`light`](light.md) | Measurements reported or nothing in scope | Unreadable input | Missing argument or spatial model | Use `validate` for the daylight rule |
| [`site`](site.md) | The site report came out | No site | Missing argument | When the site declaration must exist |
| [`levels`](levels.md) | It came out | No level defined | Missing argument | Rarely useful (`check` fails first) |
| [`diff`](diff.md) | **No differences** | **There are differences** | The input is broken | When you want to freeze a generated file |
| [`plan`](plan.md) / [`axo`](axo.md) | Written | Could not be drawn | Undeclared level name and the like | When the drawings must keep generating |
| [`graph`](graph.md) / [`stats`](stats.md) / [`runs`](runs.md) / [`layers`](layers.md) / [`json`](json.md) | Always 0 | Unreadable | Missing argument | **Not gates** — these commands pass no judgement |

Three traps.

**`diff`'s 0/1 reads the other way round.** `check`'s 0 is "it holds together"; `diff`'s 0 is "they are the same". You put `diff` in CI to protect "this generated file has not changed", and the sense inverts.

**`light` exits 0 even when a room has no windows.** Check which rooms carry `daylight:1`. The schematic profile applies `koyu.schematic.daylight.ratio` to those rooms. A violation makes `validate` exit 1.

**Cautions alone leave the exit status at 0.** To reject cautions too, run this example in Bash. `pipefail` preserves a failure from `validate` even if the JSON reader succeeds.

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

A [spatial model](../muro/mode.md) returns an incomplete assessment with no findings. The script checks `summary.state` so that this case fails even when `findings` is empty. Missing or invalid JSON also fails the job.

## Running several buildings

With several entries, stop as soon as one fails.

```sh
for f in building/*/main.muro; do
  koyu check    "$f" --strict || exit 1
  koyu validate "$f" --profile koyu.profile.schematic-screen --as-of 2026-08-03 || exit 1
done
```

A shell `for` returns only the last command's exit code, so put `|| exit 1` on each line.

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

Save the [corner contact](../diagnostics/reading.md#getting-the-code) as `bad.muro`. The CI log carries the human-facing output. **Codes never appear in the human output.** To look one up, add `--json`.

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

A file that could not be read because of a syntax error still returns valid JSON under `--json` (copied into a single `SYN01`), so a machine reader built on top of the CI log does not break.

## See also

- [koyu check](check.md) — `--strict` and `--json`
- [koyu validate](validate.md) — the rules, their levels, and the required profile
- [Diagnostics](../diagnostics/index.md) — cause and fix for every code
- [The koyu command](index.md) — the shared promises about exit codes

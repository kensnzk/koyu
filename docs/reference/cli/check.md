---
title: koyu check
mode: reference
---

# koyu check

Checks structural consistency. Use the entry file so all imported layers participate.

## Usage and flags {#usage}

```text
koyu check <entry.muro> [--json] [--strict]
```

| Flag | Effect |
|---|---|
| `--json` | Writes the diagnostics to stdout as `Diagnostic[]` JSON. **This is the only time the codes appear** |
| `--strict` | Makes the exit code 1 even when there are only warnings |

They combine. `--json --strict` writes the JSON and still returns 1 for warnings alone.

## Output {#output}

With no errors you get the green line, plus a line saying what that green means.

```sh
npx tsx src/cli.ts check examples/two-rooms.muro
```

```text
✔ Consistent — 3 spaces / 3 boundaries
  Structural consistency only — architectural validity is what koyu validate says, separately
```

The command counts relations in the composed model, including implicit boundaries. One relation can yield several drawing segments. A building gets [default walls](../muro/defaults.md#boundary) where a [spatial model](../muro/mode.md) keeps the relation unresolved. For the count on the written side, use [`koyu json`](json.md).

For `warn.muro` use the [sealed building](ci.md#sealed) without `slab:150`. Warnings keep the green line and add a count; each warning comes out first, marked `⚠`.

```sh
npx tsx src/cli.ts check warn.muro
```

```text
⚠ <absolute path>/warn.muro:line 6: Level L1 has no slab:, so not one floor is generated on this storey
✔ Consistent — 3 spaces / 3 boundaries (1 warning)
  Structural consistency only — architectural validity is what koyu validate says, separately
```

For `bad.muro` use the [corner contact](../diagnostics/reading.md#getting-the-code). If there are errors, koyu prints any warnings before the errors and omits the success line. The position prefixes the body as `<resolved absolute path>:line <n>:`.

```sh
npx tsx src/cli.ts check bad.muro
```

```text
✖ <absolute path>/bad.muro:line 6: The spaces do not touch, so no boundary can be derived: /L1/a | /L1/b
```

**Codes never appear in the human output.** To look one up, add `--json`.

## The shape of --json

With no diagnostics it is an empty array.

```sh
npx tsx src/cli.ts check examples/two-rooms.muro --json
```

```text
[]
```

Otherwise it is one object per diagnostic. `message` carries the body only; the position is carried separately by `line` and `file`, and `file` is the resolved absolute path.

```sh
npx tsx src/cli.ts check bad.muro --json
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

`code`, `severity` and `message` are always present; `line`, `file`, `path` and `related` appear only when the diagnostic has them.

**`severity` is a property of the code.** The same code is never an error one time and a warning another.

Save `grid X 0 3600` and `space /L1/a room X1..X2 Y1..Y2` on consecutive lines in `broken.muro`. The missing Y grid prevents composition. Add `grid Y 0 4000` before the space to resolve this reference. A file that **never composed into a model** — a syntax or composition error — still returns valid JSON under `--json`. The single diagnostic retains the error’s code, such as `VER06` for a newer language version. Errors without a specific code use `SYN01`.

```sh
npx tsx src/cli.ts check broken.muro --json
```

```text
[
 {
  "code": "SYN01",
  "severity": "error",
  "message": "Undefined grid line name: Y1",
  "line": 2,
  "file": "<absolute path>/broken.muro"
 }
]
```

An unreadable file takes the same path. There is no position, so neither `line` nor `file` appears.

```text
[
 {
  "code": "SYN01",
  "severity": "error",
  "message": "Cannot read file: <absolute path>/nope.muro"
 }
]
```

Without `--json` the same file produces a single `✖` line instead of JSON. Either way the exit code is 1.

## Exit codes {#exit-codes}

| Exit code | Meaning |
|---|---|
| 0 | No errors (and, under `--strict`, no warnings either) |
| 1 | There are errors / there are warnings under `--strict` / it could not be read because of a syntax or composition error |
| 2 | No file path was given (usage is printed) |

`--json` does not change the exit code. It writes the diagnostics as JSON and still returns 0 or 1 on the same test.

## A consistent but sealed building {#sealed}

Default walls can seal a building. A file with no doors or windows can still pass [`check`](../scope.md).

```muro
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

```sh
npx tsx src/cli.ts check sealed.muro
```

```text
✔ Consistent — 3 spaces / 3 boundaries
  Structural consistency only — architectural validity is what koyu validate says, separately
```

For this input, [`validate`](validate.md) reports three violations.

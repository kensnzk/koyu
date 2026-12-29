---
title: Reading a diagnostic
mode: reference
---

# Reading a diagnostic

`check` prints the message without a code. Use `--json` to look up its entry in the [diagnostic index](index.md).

## Getting the code

These rooms touch only at a corner.

```muro-bad
grid X 0 3600 7200
grid Y 0 4000 8000
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2
space /L1/b room X2..X3 Y2..Y3
boundary /L1/a /L1/b t:120
space /out outside:1
boundary /L1/a /out
boundary /L1/b /out
```

```text
✖ <absolute path>/bad.muro:line 6: The spaces do not touch, so no boundary can be derived: /L1/a | /L1/b
```

The human-readable message starts with the absolute path of the declaring layer (abbreviated to `<absolute path>`) and the line number. Use `--json` for the same message with its code.

```sh
koyu check bad.muro --json
```

```json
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

## The shape of a Diagnostic

`--json` emits an array of `Diagnostic`.

```text
interface Diagnostic {
  code: DiagnosticCode;
  severity: "error" | "warning";
  message: string;
  line?: number;
  file?: string;
  path?: string[];
  related?: Array<{ line: number; file?: string }>;
}
```

| Field | Always present | Contents |
|---|---|---|
| `code` | yes | One entry in the diagnostic ledger: three letters for the area plus a two-digit serial |
| `severity` | yes | `"error"` or `"warning"`. **An invariant property of the code**, never varying with the case |
| `message` | yes | **The body only.** It does not include the position prefix (`file:line N: `) |
| `line` | when the diagnostic has a position | The 1-based line of its provenance. Diagnostics with no written line — a derived default boundary, say — omit it |
| `file` | when `line` is present and the layer is known | That layer's resolved absolute path |
| `path` | when the subject has a path | The path of the space, zone or `polygon` concerned. A diagnostic about a boundary carries **both** paths |
| `related` | when there are related positions | The earlier of a duplicate, the other side of an overlap, the declaration that cast the shadow |

For [BND02](bnd.md#bnd02), `line` identifies the later boundary and `related` the earlier one.

```json
[
 {
  "code": "BND02",
  "severity": "error",
  "message": "Duplicate boundary: /L1/a | /L1/b (first seen at <absolute path>/bad.muro:line 6)",
  "line": 7,
  "file": "<absolute path>/bad.muro",
  "path": [
   "/L1/a",
   "/L1/b"
  ],
  "related": [
   {
    "line": 6,
    "file": "<absolute path>/bad.muro"
   }
  ]
 }
]
```

- BND05 (mixed `edge` selection), GEO02 (overlap), COL02 (shadowed column) and UID04 (duplicate name) also give one primary position and list the others in `related`.
- UID03 reports all declarations of a duplicate `uid` in `related` and the message. None takes precedence, so there is no `line`.
- VER01 reports a derived default boundary in a `koyu 0.1` file. It has no source line, so `line`, `file`, `related` and the human-readable position prefix are absent. Use the two space paths in `path`.

## Severity and exit codes

With no diagnostics, `check` exits 0 and prints the counts.

```text
✔ Consistent — 3 spaces / 3 boundaries
  Structural consistency only — architectural validity is what koyu validate says, separately
```

Warnings alone give exit 0, or 1 with `--strict`. Errors always give exit 1. Adding `--json` leaves the [exit status](index.md#severity) unchanged.

```text
⚠ <absolute path>/warn.muro:line 6: The same pair of spaces carries both an edge-restricted and an unrestricted boundary (the segments overlap): /L1/a | /L1/b
✔ Consistent — 2 spaces / 2 boundaries (1 warning)
  Structural consistency only — architectural validity is what koyu validate says, separately
```

Human-readable output groups warnings before errors. JSON preserves scan order.

## The order is the scan order

Each scan can emit several diagnostic codes for one declaration. For example, the boundary scan checks segments, openings and `seg` intervals on one boundary before moving to the next.

```muro-bad
grid X 0 3600 7200
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2
space /L1/b room X2..X3 Y1..Y2
space /out outside:1
boundary /L1/a /out t:150
  door w:800
  seg w:800 spec:X
boundary /L1/b /out t:150
  door w:800
  seg w:800 spec:X
```

The two exterior walls each carry a door and a `seg`. The result groups the codes and lines by wall.

```text
OPN05  line 8
SEG05  line 9
OPN05  line 11
SEG05  line 12
```

## The population is what is written

Checks cover each written declaration. A column array that places nothing still receives a diagnostic when another array on the same storey succeeds. Invalid interpreted values also produce diagnostics instead of silently taking defaults.

## Input failures and the SYN01 fallback {#a-syntax-error-is-copied-into-syn01}

If loading fails, `check --json` returns a single diagnostic before structural checks run. [SYN01](syn.md#syn01) is the fallback when the input error lacks a specific code such as [VER06](ver.md#ver06).

```muro-bad
grid X 0 3600
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/a room X1..X9 Y1..Y2
```

```sh
koyu check broken.muro --json
```

```json
[
 {
  "code": "SYN01",
  "severity": "error",
  "message": "Undefined grid line name: X9",
  "line": 4,
  "file": "<absolute path>/broken.muro"
 }
]
```

For this example, `check` without `--json` prints `✖ <provenance>:line N: <body>` and exits 1.

## Reading them from a program

`checkDiagnostics(model)` returns `Diagnostic[]`. `check(model)` is the compatibility layer and returns a pair of **string** arrays, `{ errors, warnings }` — those strings do carry the position prefix. When you need codes, use `checkDiagnostics`.

`DIAGNOSTIC_CODES` is the ledger itself, and looks a code's severity up.

```ts
import { checkDiagnostics, DIAGNOSTIC_CODES } from "@kensnzk/koyu/diagnostics";

for (const d of checkDiagnostics(model)) {
  console.log(d.code, d.severity, d.line, d.message);
}

DIAGNOSTIC_CODES["BND04"]; // "error"
```

**A retired spelling is rejected by the type.** The ledger is `as const`, so a key that is not in it stops the type checker — `DIAGNOSTIC_CODES["BND07"]` is a TS2551. Being unable to handle an unregistered code is the contract. To see what a retired spelling does at run time, widen the type first.

```ts
const ledger = DIAGNOSTIC_CODES as Record<string, "error" | "warning" | undefined>;
ledger["BND07"]; // undefined — retired
```

The retired numbers are listed on [Retired diagnostic codes](retired.md).

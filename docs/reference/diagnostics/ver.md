---
title: VER — the language version
mode: reference
---

# VER — the language version

The header fragment omits the building. See [a complete example](../../../examples/two-rooms.muro) with the declarations that follow it.

All VER codes are errors.

| Code | Severity | What it says |
|---|---|---|
| VER01 | error | A koyu 0.1 file has a touching pair with no boundary declared |
| VER02 | error | A koyu 0.3-or-earlier file has a habitable-room type with no `daylight` |
| VER03 | error | A koyu 0.4-or-earlier file uses 0.5 vocabulary |
| VER04 | error | A koyu 0.5-or-earlier file uses 1.0 vocabulary |
| VER05 | error | A file through 1.0 uses a retired structural type, omits the type or uses outside: or void: |
| VER06 | error | The file declares a version newer than this build reads |
| VER07 | error | The file declares a version in which a key it writes is retired |
| VER08 | error | A pre-1.5 file uses opening presentation introduced in muro 1.5 |
| VER09 | error | A pre-1.5 file uses component assets or placement introduced in muro 1.5 |
| VER10 | error | Spatial mode requires muro 1.6 |
| VER11 | error | Explicit roofs and structural members require muro 1.7 |
| VER12 | error | Rotated frames, sloped Y grids, named axes and grid cells require muro 1.8 |

## Declaring the version

Write one [supported version](../muro/version.md) in the entry, conventionally on the first line. For example:

```muro-part
muro 1.5
```

An unlisted version within the known range fails during parsing. For `koyu 0.9`:

```text
Unsupported koyu version: 0.9 (this tool supports 0.1, 0.2, 0.3, 0.4, 0.5, 1.0, 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 2.0, 2.0.0, 2.1.0)
```

Omitting the declaration selects 1.1, so VER01–VER05 do not apply.

## When an older version is accepted

Use the spelling supported by the declared version or migrate the file. Review the [exterior wall exception](../muro/version.md#one-rule-does-not-follow-the-version-line) even if no VER diagnostic appears.

## VER01 — a default boundary is derived under 0.1 {#ver01}

`error`

```muro-bad
koyu 0.1
grid X 0 3600 7200
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/a hall X1..X2 Y1..Y2
space /L1/b hall X2..X3 Y1..Y2
space /out hall
boundary /L1/a /out
boundary /L1/b /out
```

```text
A koyu 0.1 file has a touching pair with no declared boundary: /L1/a | /L1/b — in 0.2 a default wall is derived and the meaning changes. Declare the boundary, or raise the version to koyu 0.2
```

**Cause** — under 0.1, "these touch but no boundary is declared" was a warning and no boundary grew. From 0.2 on, a pair of spaces touching in plan with no declared boundary between them derives **a default `wall` boundary**. An undeclared contact came to mean "wall" rather than "undefined". The same file becomes a different building depending on the version.

**Fix** — take one of the two choices the message presents.

- Read it under the new meaning → make the first line `koyu 0.2`
- Keep 0.1's meaning → write an explicit `boundary` for the pair named

This code's body mentions `0.2` because it is the rule that sits on the seam between 0.1 and 0.2.

## VER02 — a habitable-room type with no daylight under 0.3 {#ver02}

`error`

```muro-bad
koyu 0.3
grid X 0 3600 7200
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2
space /out yard
boundary /L1/a /out
```

```text
A koyu 0.3 file has a room with no daylight: /L1/a — 0.4 does not infer the daylight scope from the type, so it falls out of the check. Write daylight:1 (in scope) or daylight:0 (out of scope), then raise the version to koyu 0.4
```

Through 0.3, `unit`, `room`, `ldk`, `bedroom` and `living` implied daylight scope. From 0.4 a space without `daylight` is excluded. Set `daylight:1` to include it or `daylight:0` to exclude it, then declare `koyu 0.4` or later. An explicit value avoids VER02. [`light`](../cli/light.md) reports measurements only.

## VER03 — 0.5 vocabulary in a 0.4-or-earlier file {#ver03}

`error`

```muro-bad
koyu 0.4
grid X 0 3000
grid Y 0 8000
level L1 0 h:2700 slab:300
level L2 3000 h:2700 slab:300
space /L1/s stair X1..X2 Y1..Y1+7000 stair:N
space /L2/s stair X1..X2 Y1..Y1+7000
space /out yard
stack s L1..L2 type:stair
boundary /L1/s /out
boundary /L2/s /out
```

```text
A koyu 0.4 file uses a 0.5 word: /L1/s carries stair: (a vertical circulation) — raise the version to koyu 0.5
```

**Cause** — an implementation at 0.4 or earlier does not know the four words introduced in 0.5. It skips them, and **the shape is silently not generated**.

| 0.5 word | How the body names it |
|---|---|
| A vertical-circulation declaration (`stair:` `ramp:` `escalator:` `lift:`) | `/L1/s carries stair: (a vertical circulation)` |
| A drawn line (`line`) | `/L1/a \| /L1/b carries line (a drawn line)` |
| A column (`column`) | `column` |
| A basement (`underground:`) | `level B1 carries underground:` |

**Fix** — make the first line `koyu 0.5`. If you are not using the new words, 0.4 is fine as it is.

## VER04 — 1.0 vocabulary in a 0.5-or-earlier file {#ver04}

`error`

```muro-bad
koyu 0.5
grid X 0 3600 7200
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2
space /L1/b room X2..X3 Y1..Y2
space /out yard
boundary /L1/a /out t:150
  door w:800 edge:S name:D1
drop /L1/b
over /L1/a /out
  - door D1
```

```text
A koyu 0.5 file uses a 1.0 word: drop /L1/b (a composition removal) — raise the version to koyu 1.0
A koyu 0.5 file uses a 1.0 word: over /L1/a /out (a composition override) — raise the version to koyu 1.0
A koyu 0.5 file uses a 1.0 word: - door D1 (a set edit under over) — raise the version to koyu 1.0
```

**Cause** — an implementation at 0.5 or earlier does not know the composition edits introduced in 1.0.

| 1.0 word | How the body names it |
|---|---|
| An override (`over`) | `a composition override` |
| A removal (`drop`) | `a composition removal` |
| A set edit under `over` (`+` `-` `=`) | `a set edit under over` |

The reasoning matches VER03, but the consequence is worse. An older implementation cannot read the line as a word at all: neither the override nor the removal happens, and **the file silently becomes a different building**.

**One diagnostic per edit.** Each edit line in the example receives its own diagnostic.

**Fix** — make the first line `koyu 1.0`. If you are not using composition edits, 0.5 is fine as it is.

## VER05 — a 1.0-or-earlier file writes `exterior` / `void` in the type position {#ver05}

`error`

```muro-bad
koyu 1.0
grid X 0 3600
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2
space /out exterior name:外部
boundary /L1/a /out t:120
  door w:900 edge:S
```

```text
A koyu 1.0 file writes exterior in the type position: /out — 1.1 reads no meaning from the type, so this space silently stops being outside (it becomes indoor floor area). Write outside:1 instead, then raise the version to koyu 1.1
```

Through 1.0 the types `exterior` and `void` had structural meaning. From 1.1, type labels alone leave exterior regions countable and can put floors in voids. On the mixed-use example, losing those flags changed the measured floor area from 31,606.24 to 33,004.00 m².

Preserve the flags when migrating to `koyu 1.1` or later.

| Earlier declaration | Replacement |
|---|---|
| `space /out exterior` | `space /out outside:1` |
| `space /L2/hole void X1..X2 Y1..Y2` | `space /L2/hole X1..X2 Y1..Y2 void:1` |

For example, `space /out yard` alone does not mark the space outside. The reverse mismatch also triggers VER05. A file through 1.0 cannot omit a space type or use `outside:` or `void:`.

## VER06 — the file is newer than this build of koyu {#ver06}

`error`

```muro-bad
muro 9.9
unit mm
```

```text
This file is written in muro 9.9, and this build of koyu (0.36.0) reads up to 2.1.0. The file is not the problem — upgrade koyu
```

The version exceeds this build's newest supported version. Parsing stops and `check --json` reports a single diagnostic. Check the spelling and compare `koyu --version` with the file's requirements. A later build may support the requested version. VER06 cannot confirm that such a build exists.

An unknown keyword or a gap in the supported version range, such as `koyu 0.6`, gives [SYN01](syn.md). Check the spelling against the [syntax index](../muro/index.md).

```text
Unsupported koyu version: 0.6 (this tool supports 0.1, 0.2, 0.3, 0.4, 0.5, 1.0, 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 2.0, 2.0.0, 2.1.0)
```

## VER07 — the file declares a version in which a key it writes is retired {#ver07}

`error`

```muro-bad
muro 1.5
grid X 0 4000 8000
grid Y 0 4000
level L1 0 h:2400 slab:150
zone /L1/A name:Aタイプ use:exclusive
space /L1/A/ldk ldk X1..X2 Y1..Y2 name:LDK
space /out outside:1
boundary /L1/A/ldk /out
```

```text
✖ ver07.muro:line 5: A muro 1.5 file carries use: on zone /L1/A — use is retired after muro 1.2. Write a namespaced key of your own (lease.category:, fire.compartment:, dept.name:) instead, or keep the file at muro 1.2
```

**Cause** — `use` is retired after muro 1.2. It was never an architectural use: it held one grouping per space, so a tenancy, a fire compartment and a department all competed for the same key, and whichever you wrote shut the others out. A room's purpose is the [type position](../muro/space.md); every other division of the building is a namespaced key, and a space may carry as many of those as it likes.

**The fix — write a namespaced key of your own.** The name is yours; core reads none of them.

```muro
muro 1.5
grid X 0 4000 8000
grid Y 0 4000
level L1 0 h:2400 slab:150
zone /L1/A name:Aタイプ lease.category:exclusive fire.compartment:c3
space /L1/A/ldk ldk X1..X2 Y1..Y2 name:LDK
space /out outside:1
boundary /L1/A/ldk /out
```

[`koyu stats --by <key>`](../cli/stats.md) totals floor area by any key you name, so the figures `By use:` used to give come back the moment you ask for them — and so do the ones it could never give.

**The other way out is to keep the file at muro 1.2.** A file that declares 1.2 or earlier goes on writing `use:`, goes on inheriting it from its zones, and goes on meaning exactly what it meant. Nothing migrates on its own.

**Why the key stays in the ledger.** Taking the row out of `ATTR_LEDGER` would make `use:` unknown at *every* version at once, because the ledger check does not read the version — so a muro 1.1 file would start failing with [ATT03](att.md#att03) for a word 1.1 legitimately has. The row is what keeps the old reading alive; VER07 is what stops the new one.

## VER08 — a pre-1.5 file uses 1.5 opening presentation {#ver08}

`error`

```muro-bad
muro 1.4
grid X 0 4000
grid Y 0 4000
level L1 0 h:2600 slab:150
space /L1/a room X1..X2 Y1..Y2
space /out outside:1
boundary /L1/a /out edge:N
  door w:1600 hinge:W swing:a style:sliding-double
boundary /L1/a /out edge:S
boundary /L1/a /out edge:E
boundary /L1/a /out edge:W
```

```text
✖ ver08.muro:line 8: A muro 1.4 file uses a 1.5 opening style: sliding-double on door (/L1/a | /out) — raise the version to muro 1.5
```

**Cause** — leaf counts, sliding arrangements, automatic variants, entrances, gates, explicit
window operations and curtain-wall panel division are new interpreted values in muro 1.5. A
processor implementing 1.4 rejects them, so a file using a new style or `panels:` cannot declare
itself as 1.4.

**The fix** — raise the first line to `muro 1.5`. The original `hinged`, `sliding` and `auto`
values remain valid under their earlier versions.

## VER09 — a pre-1.5 file uses components {#ver09}

`error`

```muro-bad
muro 1.4
asset WC component w:700 d:1200 plan-svg:./wc.svg
```

```text
A muro 1.4 file declares a 1.5 component asset: WC — raise the version to muro 1.5
```

**Cause** — component asset declarations and the area's `asset:`, alignment, offset and rotation
attributes arrive in muro 1.5. A processor implementing 1.4 cannot read that placement contract.

**The fix** — raise the first line to `muro 1.5`.

## VER10 — spatial mode before muro 1.6 {#ver10}

`error`

```muro-bad
muro 1.5
mode spatial
```

`mode spatial` changes how unwritten boundaries are read. It requires `muro 1.6`.
The parser rejects it under an earlier or undeclared version before deriving any walls.
Declare the newer version in the entry file, or remove the mode to retain the building reading.

## VER11 — roofs and structural geometry require muro 1.7 {#ver11}

`error`

```muro-bad
muro 1.6
level L1 0
roof /cover level:L1 type:flat
```

Declare `muro 1.7` to write a `roof`, a `beam`, a `foundation` or a column with an explicit centre and storey sections. Earlier editions retain their existing column array and slab behaviour.

## VER12 — rotated frames, sloped Y grids, named axes and cells require muro 1.8 {#ver12}

`error`

```muro-bad
muro 1.7
grid X 0 4000
grid Y 0 4000
axis D1 X1,Y1 X2,Y2
```

Declare `muro 1.8` in the entry layer when declaring a rotated frame, a Y-grid slope, a named axis or a grid cell. The diagnostic identifies the source file and line containing the new declaration.

A `frame:` attribute on a column or pad foundation also requires this edition, including `frame:XY`.

## Why declare a version at all

Declare a version to preserve earlier semantics or use vocabulary introduced after 1.1. Check [migration requirements](../muro/version.md) before changing the header.

<a id="related"></a>

[Vertical circulation](run.md) · [Drawn lines](lin.md) · [Columns](col.md) · [Syntax and composition](syn.md) · [`koyu check`](../cli/check.md)

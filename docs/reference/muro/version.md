---
title: muro — the version line
mode: reference
---

# muro — the version line

For a new building, write the muro version once in the entry file.
See [a complete example](../../../examples/two-rooms.muro).

```muro-part
muro 2.1.0
```

Accepted spellings, from oldest to newest:

```text
0.1   0.2   0.3   0.4   0.5   1.0   1.1   1.2   1.3   1.4   1.5   1.6   1.7   1.8   1.9   2.0   2.0.0   2.1.0
```

Omitting the line selects `1.1`. New notation requires an explicit version. Check old files that used `exterior` or `void` as types before relying on that default. See [VER05](../diagnostics/ver.md#ver05).

`muro 2.1.0` supports placement at named points for [opening projections](detail.md#opening-projections) and [standalone parts](detail.md#standalone-parts) in details and joints. Version 2.0.0 supports explicit projections.

`muro 2.0` and `muro 2.0.0` have the same building semantics, including [named flights](vertical-circulation.md#named-flights-and-landings), rise, riser count and floor openings derived from finished floors. Canonical JSON preserves the spelling. Switching between these headers alone changes only the version in a [model difference](../cli/diff.md).

## Migrating a building from 2.0.0 to 2.1.0

Keep the existing header to retain explicit projections. Before changing
it, review opening parts that have only one profile. Add `extend local`
to keep a part in its original view. Check any supplied opening dimensions
against the bound dimensions. A mismatch reports [OPN14](../diagnostics/opn.md#opn14).
Review the placed sections with `sheet --check`. The building migration
alone does not require changing the [drawing version](../drawing.md).

## Migrating a building from 1.9 to 2.0.0

Use [`koyu migrate`](../cli/migrate.md) for a dry run or a patch. To review a migration manually, follow these steps.

1. Keep a copy of the old entry beside the candidate so that relative imports resolve to the same layers. Change the version in the candidate.
2. Run `koyu diff old.muro candidate.muro`. Review every [opening interval](../cli/diff.md#opening-intervals) and placement change. An explicit `sill` sets the bottom above the storey level. The earlier window head is 2000 mm above that level. To keep the old head, omit the sill if the type supplies none, or set the bottom to 2000 mm minus the opening height if that value is nonnegative. Ordinary doors previously started at the storey level.
3. Inspect [type revisions](asset.md). A later winning default can change earlier placements. Supply explicit placement values to retain the intended dimensions or positions.
4. Run `koyu check candidate.muro --strict` and review the affected cuts. Resolve a head outside its wall before issuing drawings. A valid interval can still differ from the previous one.

### Exterior walls in earlier versions {#one-rule-does-not-follow-the-version-line}

In building mode, uncovered perimeter produces [exterior walls](defaults.md) in every accepted version, including 0.1 and undeclared files. A file read by a processor through 1.3 can therefore gain walls when read today. [BND08](../diagnostics/bnd.md#bnd08) identifies affected spaces. In [spatial mode](mode.md), undeclared faces remain unresolved.

## The word is `muro` from 1.2, and `koyu` before it

Use `koyu` through 1.1 and `muro` from 1.2. Write the line once in the [entry file](#how-the-line-is-written), for example `muro 2.1.0`. An entry with no line uses `1.1`. Change both the keyword and number when moving from 1.1 to 1.2.

```text
koyu 1.1   →   muro 1.2
```

Each version accepts one keyword. The other spelling fails in either direction.

```text
muro 1.1   The muro keyword arrives in 1.2, and a 1.1 processor cannot read it — a 1.1 file declares itself "koyu 1.1"
koyu 1.2   muro 1.2 names itself muro: write "muro 1.2". The koyu spelling names the implementation and stops at 1.1
```

## Newer means later in that list, not later in the alphabet

A missing patch compares as zero. Only spellings in the supported list are accepted. See [compatibility](../stability.md).

## How the line is written

Exactly two tokens: the word and the version.

| Written | Result |
|---|---|
| `muro 1.2` | accepted |
| `muro` | `muro takes a version: muro 2.1.0` |
| `muro 1.2 latest` | `Extra tokens on the muro version declaration: latest` |
| `muro 0.6` | `Unsupported muro version: 0.6 (this tool supports 0.1, 0.2, 0.3, 0.4, 0.5, 1.0, 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 2.0, 2.0.0, 2.1.0)` |

**It is declared in the base layer only, and only once.**

- In any other layer: `The version is declared only in the base layer (the entry)`
- Twice: `The version is declared once (already 1.2)` — **declaring the same version twice is also an error.** The discipline matches `grid`: it forbids a silent override decided by composition order
- The position in the file is free; it need not be the first line

## An older version is accepted only where the meaning is preserved

If a declaration conflicts with the selected version, use `check --json` to identify the [VER code](../diagnostics/ver.md). The examples below show the affected vocabulary. The linked diagnostics include complete failing inputs and repairs.

### VER01 — a default boundary is derived under 0.1

Version 0.2 introduces the default wall between touching regions on one level. [VER01](../diagnostics/ver.md#ver01) requires an explicit boundary in 0.1.

```text
A koyu 0.1 file has a touching pair with no declared boundary: /L1/a | /L1/b — in 0.2 a
default wall is derived and the meaning changes. Declare the boundary, or raise the
version to koyu 0.2
```

### VER02 — daylight scope was inferred from the type before 0.4

Version 0.4 makes daylight scope explicit. For the affected types, set `daylight:1` or `daylight:0` before raising the version. See [VER02](../diagnostics/ver.md#ver02).

```text
A koyu 0.3 file has a room with no daylight: /L1/a — 0.4 does not infer the daylight scope
from the type, so it falls out of the check. Write daylight:1 (in scope) or daylight:0
(out of scope), then raise the version to koyu 0.4
```

### VER03 — a 0.5 word in a file declaring 0.4 or older

Version 0.5 introduces `stair:`, `ramp:`, `escalator:` and `lift:` on spaces, `line` under a boundary, `column` and `underground:` on levels. See [VER03](../diagnostics/ver.md#ver03).

```text
A koyu 0.4 file uses a 0.5 word: /B1/st carries stair: (a vertical circulation) — raise the
version to koyu 0.5
```

### VER04 — a 1.0 word in a file declaring 0.5 or older

Version 1.0 introduces [`over`, `drop` and set edits](over-drop.md). See [VER04](../diagnostics/ver.md#ver04).

```text
A koyu 0.5 file uses a 1.0 word: over /L1/a name:Room (a composition override) — raise the
version to koyu 1.0
```

### VER08 — 1.5 opening presentation in a file declaring 1.4 or older

Version 1.5 extends [door styles](door.md) and [window styles](window.md) and introduces `panels:`. Earlier `hinged`, `sliding` and `auto` values remain available. See [VER08](../diagnostics/ver.md#ver08).

```text
A muro 1.4 file uses a 1.5 opening style: sliding-double on door (/L1/a | /out) — raise the version to muro 1.5
```

### VER09 — component assets and placement in a file declaring 1.4 or older

Version 1.5 introduces [component assets](asset.md) and [area placement](area.md) by asset, alignment, offset and rotation. See [VER09](../diagnostics/ver.md#ver09).

```text
A muro 1.4 file declares a 1.5 component asset: WC — raise the version to muro 1.5
```

## What the version covers

Language versions govern notation, composition and meaning. Koyu releases also cover validation rules and SVG appearance, which can change independently. Bundled examples target the newest language. See [stability](../stability.md).

### VER11 — roofs and structural geometry require muro 1.7

Declare `muro 1.7` to write a `roof`, a `beam`, a `foundation` or a column with an explicit centre and storey sections. Earlier editions retain their existing column array and slab behaviour.

### VER12 — grid frames, inclined Y grids, named axes and grid cells require muro 1.8

Column and pad foundation declarations also require this edition when they specify a section orientation with `frame:`.

Declare `muro 1.8` to define a rotated grid frame, a Y-grid slope, an additional named axis, or a cell perimeter. Muro 1.8 also supports [swing-relative opening jambs](door.md#hinge--which-jamb-it-hangs-on). With no Y-grid slope, the existing X and Y grid families are orthogonal.

A return stair can independently specify its [upper arrival line](vertical-circulation.md#an-independent-arrival-line) in muro 1.8. An omitted line uses the departure station as in earlier versions.

A [grid-intersection cell](space.md#grid-intersection-cells) may have a concave outer perimeter and inner perimeters. The optional canonical space field `holes` preserves each written inner ring.

### Station names and wall dimensions

Muro 1.9 accepts [explicit station names](grid.md#grid-line-names). Place a [wall interval](door.md#at--where-along-the-segment) by a centre ratio or an end gap in mm. To migrate a grid position, measure the gap on the resolved segment and select that segment explicitly.

### Detail declarations

[Detail declarations](detail.md) and [paths and surface elevations](paths.md) require muro 2.0 or later. When upgrading, [review sills and asset defaults](#migrating-a-building-from-19-to-200) on [doors](door.md) and [windows](window.md).

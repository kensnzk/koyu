---
title: muro — the version line
mode: reference
---

# muro — the version line

The header fragment omits the building. See [a complete example](../../../examples/two-rooms.muro) with the declarations that follow it.

```muro-part
muro 2.1.0
```

**One line declaring which version of the semantics this file is read under.** These are the accepted versions, and the order is the order of old to new.

```text
0.1   0.2   0.3   0.4   0.5   1.0   1.1   1.2   1.3   1.4   1.5   1.6   1.7   1.8   1.9   2.0   2.0.0   2.1.0
```

Write `muro 2.1.0` to use [opening projections](detail.md#opening-projections) and [standalone parts](detail.md#standalone-parts) with placement at named points in details and joints. `muro 2.0.0` keeps its explicit projections. The earlier `muro 2.0` spelling has the same building semantics. Canonical JSON records the exact declaration. Changing only the header changes only the version field in the [model difference](../cli/diff.md). Both spellings accept [named flights](vertical-circulation.md#named-flights-and-landings) and derive the same stair rise, riser count and floor openings from the finished floors. A missing patch compares as zero for ordering. Only listed spellings are accepted.

**Omitted, the file is read as `1.1` — and always will be.** The reading of an undeclared file is frozen; it does not follow the newest version.

That is a promise about the future, so it is worth saying plainly: **a file with no version line is read as 1.1 even now that 1.2 exists.** Newer semantics are opt-in, and the way you opt in is by naming the version.

It used to follow the newest, which meant an undeclared file was re-read under new semantics every time the tool moved, silently — nothing reports the absence of a declaration. The 1.0 → 1.1 move stopped reading `exterior` out of the type position, and undeclared files written in the old dialect lost their outside spaces without a word. Freezing removes that rather than warning about it.

The cost is the same statement from the other side: **an undeclared file never gets new notation.** Write the line to move forward.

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

### One rule does not follow the version line

**In the building reading (no `mode spatial`), the rule that makes a face onto the outside a wall reaches every accepted version.** A run of perimeter that no declared boundary covers carries a wall in a file declaring `0.1`, in a file declaring nothing, and in every version between — not only in the one that introduced it.

This is the one place muro sets aside "a file written this way keeps meaning this", and it is set aside deliberately rather than overlooked. Up to 1.3 that face got no wall at all, so an older file read this way gains walls it did not have. The reason for reading it that way anyway is that the alternative — refusing every file that has not closed its envelope — would refuse most files ever written, including every one with no version line; and the state being refused is one nobody chose, since nothing reported it. [BND08](../diagnostics/bnd.md#bnd08) fires on exactly the files this affects, so no file changes meaning without saying so.

Everything else on this page holds. A word retired at a version stays readable at the versions that had it, notation added at a version stays unavailable before it, and the [VER diagnostics](../diagnostics/ver.md) stop the combinations where the declared version and vocabulary disagree.

## The word is `muro` from 1.2, and `koyu` before it

**muro is the language. koyu is the implementation that reads it.** Until 1.2 the version line was spelled with the implementation's name, which said the wrong thing: a file declares which language it is written in, not which program will open it.

**One spelling per version, and never both.**

| Version | The line is written |
|---|---|
| `1.2` and later | `muro 1.2` |
| `1.1` and earlier | `koyu 1.1` |

A file written before 1.2 keeps saying `koyu`, keeps being accepted, and keeps meaning exactly what it meant. **Nothing migrates.** Raising such a file to 1.2 means changing the word and the number together, because they belong to each other:

```text
koyu 1.1   →   muro 1.2
```

Writing the wrong word for the version is an error, in both directions.

```text
muro 1.1   The muro keyword arrives in 1.2, and a 1.1 processor cannot read it — a 1.1 file declares itself "koyu 1.1"
koyu 1.2   muro 1.2 names itself muro: write "muro 1.2". The koyu spelling names the implementation and stops at 1.1
```

**Why not accept both spellings for every version.** Because then one declaration would have two forms, and the [canonical form](../json/index.md) would stop being unique — which is the property the whole conformance suite rests on. Refusing the wrong pairing costs an error message; allowing it would cost the guarantee.

## Newer means later in that list, not later in the alphabet

**`1.2` is newer than `0.5`.** Compared as strings, `"0.5" > "1.0"`, so leaving the comparison to the spelling would make the newest version look like the oldest. The order is always decided by the index in the list above.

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

**A file that declares an older version passes only if it means the same building it meant to a processor of that version.** Where the same text would mean a different building, `check` stops and offers two ways out — write the meaning explicitly, or raise the version.

The diagnostics below say this. They are errors, and `check --json` carries the code.

### VER01 — a default boundary is derived under 0.1

From `0.2` onward, a touching pair of spaces with regions on the same level gets a derived `wall` boundary when none is declared. In a file declaring `0.1`, such a pair means a different building depending on whether the boundary exists.

```text
A koyu 0.1 file has a touching pair with no declared boundary: /L1/a | /L1/b — in 0.2 a
default wall is derived and the meaning changes. Declare the boundary, or raise the
version to koyu 0.2
```

**The fix**: declare the boundary, or raise the version to `koyu 0.2` or above.

### VER02 — daylight scope was inferred from the type before 0.4

Up to `0.3`, the types `unit`, `room`, `ldk`, `bedroom` and `living` were inferred to be in scope for the daylight check. From `0.4` the scope is the declaration `daylight:1` alone, so a space of one of those types with no `daylight` silently drops out of the check the moment the version is raised.

```text
A koyu 0.3 file has a room with no daylight: /L1/a — 0.4 does not infer the daylight scope
from the type, so it falls out of the check. Write daylight:1 (in scope) or daylight:0
(out of scope), then raise the version to koyu 0.4
```

**The fix**: write `daylight:1` (in scope) or `daylight:0` (out of scope), then raise the version to `koyu 0.4` or above.

### VER03 — a 0.5 word in a file declaring 0.4 or older

A processor of `0.4` or earlier does not know the words introduced in `0.5`. Where it does not know the word, the shape is simply never generated. There are five.

| Word | Where it is written |
|---|---|
| `stair:` `ramp:` `escalator:` `lift:` | a vertical circulation on a space |
| `line` | a drawn line under a boundary |
| `column` | a column declaration |
| `underground:` | a level below ground |

```text
A koyu 0.4 file uses a 0.5 word: /B1/st carries stair: (a vertical circulation) — raise the
version to koyu 0.5
```

**The fix**: raise the version to `koyu 0.5` or above.

### VER04 — a 1.0 word in a file declaring 0.5 or older

A processor of `0.5` or earlier does not know the composition words introduced in `1.0`. **It cannot read those lines as words at all, so neither the override nor the removal happens — it silently becomes a different building.** There are three.

| Word | What it does |
|---|---|
| `over` | overrides a space, zone, boundary, level or asset |
| `drop` | removes a space, a boundary or a column declaration |
| `+` `-` `=` under `over` | adds to, removes from, or replaces a member of a set (openings, `seg`, `area`) |

```text
A koyu 0.5 file uses a 1.0 word: over /L1/a name:居室 (a composition override) — raise the
version to koyu 1.0
```

**The fix**: raise the version to `koyu 1.0`.

### VER08 — 1.5 opening presentation in a file declaring 1.4 or older

Muro 1.5 adds explicit values for multiple leaves, sliding arrangements, automatic doors,
entrances, gates, vertically operated doors, window operations and explicit curtain-wall panel
division. A processor implementing 1.4 rejects those styles and `panels:`, so a file using one
cannot declare itself as 1.4.

```text
A muro 1.4 file uses a 1.5 opening style: sliding-double on door (/L1/a | /out) — raise the version to muro 1.5
```

**The fix**: raise the version to `muro 1.5`. The original `hinged`, `sliding` and `auto` values
remain valid under their earlier versions.

### VER09 — component assets and placement in a file declaring 1.4 or older

Muro 1.5 adds `component` assets and the area's `asset:`, X/Y alignment, X/Y offset and rotation
attributes. A processor implementing 1.4 cannot read that placement contract.

```text
A muro 1.4 file declares a 1.5 component asset: WC — raise the version to muro 1.5
```

**The fix**: raise the version to `muro 1.5`.

## What the version covers

The version belongs to **the language, its semantics and the rules of composition**. It promises that what could be read under this version stays readable with the same meaning, and it is counted separately from the version of the implementation. Therefore:

- A change to what the language means raises the version. The same text never starts meaning a different building without one
- **Adding a judgement does not move it.** Rules about architectural validity live on the `koyu validate` face, and adding one changes the meaning of no existing file
- Drawing is not covered either. The look of the SVG produced from the same shape may change

The bundled examples are always written at the newest version. A change that raises the version brings the examples along in the same change.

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

[Detail declarations](detail.md) require `muro 2.0.0` in the entry layer. Before opting in, review explicit [door](door.md) and [window](window.md) sills, including those on assets. Remove the sill to retain the previous head alignment. Keep the number to locate the opening bottom. [Paths and surface elevations](paths.md) also require muro 2.0.0.

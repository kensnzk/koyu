---
title: koyu section
mode: reference
---

# koyu section

Writes a section cut through the building or the local views of a named detail as SVG. The `--detail` and `--for` selectors use the NFC spelling of the name. For a building section, `--at` takes a [grid reference](../muro/positions.md), including literal numbers and prime marks.

When the Y family has a slope, `--at Y2+450` follows the oblique line through the offset at X1. The default view faces the north side of that line; `--look S` reverses it. An X section labels the Y axes where they actually cross the chosen X position.

A section such as `--at A2+450` follows the rotated frame. Offsets are measured in that frame. The section shows its intersecting B axes.

For a [named axis](../muro/grid.md#named-lines-and-their-intersections), use `--at D1`. The default view looks to the left of its first-to-second defining point. `--look right` reverses the view. The [`sectionForm` and `svgSection` APIs](../form/section.md#the-plane-and-which-way-it-is-faced) also accept a directed plan line for an arbitrary vertical cut.

## koyu section arguments {#arguments}

```text
koyu section <entry.muro> --at <X3|X3+450|Y2-600> [--look N|E|S|W] [--opening-details <selection>] [-s <scale>] [-o <out.svg>] [--style <name>] [--language en|ja]
koyu section <entry.muro> --detail <name> [--for <opening>] [--view <view>] [-s <scale>] [-o <out.svg>] [--style <name>] [--language en|ja]
```

Choose one cutting plane or one detail. The drawing goes to a file and stdout reports the path.
If a [full opening cut](../form/section.md#detail-replacement) cannot use
a single detail, the command keeps the ordinary opening, writes a warning
to standard error and still writes the SVG.

## Local detail

For a [standalone part](../muro/detail.md#standalone-parts), select the definition directly. For example, run `koyu section examples/underground-museum/sash/main.muro --detail GlazingBead --view section` without a host selector.

`--detail` selects a `detail` by name. Its authored views appear together at the same scale. Select a single authored view with `--view plan`, `--view section` or `--view elevation`. Selecting a missing view is a usage error. Coordinates are local to each view. The command draws the paths, circular arcs, dimensions and notes stored in the derived detail. The heading lists the dimensions bound to the building in millimetres. The drawing includes no projected geometry from the rest of the building.

Add `--for` with a unique opening name or its full Form reference to draw one application. It is required when the definition reads host dimensions. The default path is `out/detail-<name>.svg` with a suffix for the selected opening when present. A [declared insertion](../muro/detail.md) applies to the building section selected with `--at`. Set `-s` or `--scale` in pixels per millimetre, or omit it to fit the views automatically. The style and output flags below apply to both commands. Cutting plane, direction and roof options apply only to the building section.

In muro 2.0, a numeric placement name uses the [parsed value](../muro/lines.md).
For `name:0123`, use `--for 123` on the command line or `for:123` in a drawing.
The opening schedule uses the same spelling. A prefix such as `W0123` keeps the zeros.

## Building section flags

| Flag | Effect |
|---|---|
| `--opening-details <selection>` | Select [opening details](index.md#opening-details) for this cut and visible fronts beyond the cut. |
| `--style <name>` | Sheet palette: `ink` (default), `blueprint` or `classic`. See [drawing styles](index.md#drawing-styles). |
| `--language` | [Drawing language](index.md#drawing-language) for generated text. |
| `--at <reference>` | **Required.** The cutting plane, as a grid line with an optional whole-millimetre offset. The axis of the named line decides which way the plane runs: `X3` is the plane `x = X3` |
| `--look <N\|E\|S\|W>` | The direction of view. It must **cross** the plane: `E` or `W` for an X reference, `N` or `S` for a Y one. Defaults to `W` and `N` |
| `-s <n>` / `--scale <n>` | px per mm. Defaults to `0.05`, the same as [`plan`](plan.md), so a plan and a section of one building can be laid side by side |
| `-o <path>` / `--out <path>` | Where to write. Defaults to `out/section-<the reference>.svg` |

Use `--roof-sketches` to include recorded schematic assumptions for explicit roof declarations, or `--no-roof-sketches` to use only specified geometry. Without either flag, spatial mode uses the specified geometry and building mode enables the sketch assumptions.

## koyu section output {#output}

```sh
npx tsx src/cli.ts section examples/house/main.muro --at X2+900 -o out/house-section.svg
```

```text
Generated the section: out/house-section.svg
```

![Section of a two-storey house: storey datums L1 +0, L2 +2900 and R +5800 down the left margin, the rooms cut open and named, the far wall standing behind them with its windows as pale openings](../../img/house-section-X2+900.svg)

The output directory is created if it does not exist.

## What is on the sheet

The sheet’s solid drawing ink marks cut walls, slabs, columns and vertical circulation. Authored roof faces, beams and foundations use their member colours. A roof surface with zero thickness has a cut line. It is the [`cut` classification of the shape](../form/section.md) itself; there is no operation that works out a poché on the paper side.

**Behind it stands what the plane did not cut**, painted far to near. A wall seen head-on carries its openings as holes, because [a wall is the run of intervals its openings split it into](../form/bodies.md) before any drawing starts.

**Down the left margin runs the storey ladder** — every declared level, its name and its height. A level with no space on it still gets its datum, so a roof level declared without spaces widens the sheet rather than falling off it. [`koyu levels`](levels.md) is the same ladder in text.

**Across the top run the grid lines of the other axis.** The axis the plane is named on gets no bubbles: every one of its lines would land on the same point.

## Three quirks

**A plane on a grid line usually runs along a wall.** Spaces are allocated to grid bays, so boundaries land on grid lines — in `examples/two-rooms.muro` the `t:120` partition stands exactly on `X2`, and `--at X2` pochés its whole length. That is a correct drawing of a poor cut. Offset the plane into the bay (`--at X2+900`) to cut through the rooms.

**The ground line is drawn at z 0, and it is a convention of the sheet.** koyu holds no ground level: [`origin elevation:`](../muro/origin.md) is the height of model z 0 in a vertical reference system and is explicitly not GL, not 地盤面, not 平均地盤面. Nothing in the source can say where the ground is, so the line is drawn where the ground storey sits in every model that does not say otherwise. A model whose z 0 is not grade gets the line in the wrong place, and is expected to.

**`--at=X3` does nothing.** Separate a flag from its value with a space. This is the same wart [`plan`](plan.md) carries on `-l`.

## A calling mistake is returned as a calling mistake

```sh
npx tsx src/cli.ts section examples/house/main.muro
```

```text
Usage: koyu section <file.muro> --at <X3|X3+450|Y2-600> [--look N|E|S|W] [--opening-details <selection>] [-s <scale>] [--style <name>] [-o <out.svg>]
       koyu section <file.muro> --detail <name> [--for <opening>] [--view <view>] [-s <scale>] [--style <name>] [-o <out.svg>]
```

```sh
npx tsx src/cli.ts section examples/house/main.muro --at X9
```

```text
Undefined grid reference: X9 (declared: X1 X2 X3 Y1 Y2 Y3)
```

```sh
npx tsx src/cli.ts section examples/house/main.muro --at X2 --look N
```

```text
--look N runs along X2 rather than across it (an X reference is looked at from E or W, a Y reference from N or S)
```

## koyu section exit codes {#exit-codes}

| Exit code | Meaning |
|---|---|
| 0 | It was written |
| 1 | It could not be drawn (the whole building stands behind the viewer), or the input could not be read |
| 2 | The selector is missing or unknown, the chosen direction runs along the plane, or the detail flags are incompatible |

A transverse stair cut on an internal subdivision shows the shared
edge once when the adjoining cells have matching top and bottom
elevations. An isolated tangent at a tapered tread corner does not
activate a step replacement.

**An empty SVG is never written out silently and announced as "generated".**

## See also

- [koyu elevation](elevation.md) — the same drawing with the plane outside the mass
- [koyu plan](plan.md) — the horizontal cut
- [koyu levels](levels.md) — the storey ladder in text
- [The section](../form/section.md) — the classified set this draws
- [Positions and regions](../muro/positions.md) — the grid reference `--at` takes

If the detail layout runs out of space for a note or a dimension, the
command reports the item and leaves an existing output file unchanged.

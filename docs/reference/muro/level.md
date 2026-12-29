---
title: "level — storeys, ceilings and slabs"
mode: reference
---

# level — storeys, ceilings and slabs

`level <name> <z> [h:] [slab:] [pitch:] [underground:]` assigns a floor elevation. See [a complete example](../../../conformance/cases/syntax-level-z/main.muro).

```muro-part
level L1 0 h:3600 slab:600
level L4..L10 11000 pitch:3000 h:2500 slab:450
level R 30200 slab:500
```

## Positionals

| Position | Meaning |
|---|---|
| name | The level's name. Used as the first segment of a space path (`/L1/hall`) |
| z | The floor level in mm. May be negative |

The name is a free word, but **a range declaration is distinguished from a single one by its spelling** — a name containing `..` is read as a range.

z is a number in the same coordinate system as the [grid](grid.md), and where the origin sits is your choice. The order of levels is the order of their z, not of their names.

## Attributes

| Key | Value | Meaning |
|---|---|---|
| `h:` | positive number, mm | The base ceiling height — the default for spaces on this storey |
| [`slab:`](#slab) | positive number, mm | Floor thickness measured down from this level’s FL |
| `pitch:` | positive number, mm | The storey height of a range declaration. Only on a range |
| `underground:` | `0` / `1` | Declares that the level is below ground |

A level has no attribute bag. An extra key such as `undergound:1` fails during parsing. On elements with an attribute bag, an unknown unqualified key gives [ATT03](../diagnostics/att.md#att03).

```muro-bad
grid X 0 3600
grid Y 0 4000
level L1 0 h:2400 slab:150 undergound:1
space /L1/a room X1..X2 Y1..Y2
```

```text
✖ levelkey.muro:line 3: level carries undergound:, which is not in the ledger (level reads h / slab / pitch / underground)
```

## h: — the base ceiling height

`h:` is the **default** ceiling height for spaces on this storey. A space's own `h:` wins over it.

A [space](space.md) can also specify a ceiling underside, a [profile](paths.md) or a [detail](detail.md). Without an effective height, koyu cannot place a ceiling.

```text
The ceiling height of /L2/a cannot be determined (neither the space's h: nor level L2's h: is there)
```

In building mode [SUF01](../diagnostics/suf.md#suf01) reports this as an error for an indoor space with a region and a known level. Voids, exterior and semi-outdoor spaces are exempt, as are spaces in spatial mode. A [roof](roof.md) with its own surface elevations can still be placed.

## Range declarations — level L4..L10

```muro-part
level L2..L4 4400 pitch:3400 h:2700 slab:400
```

A name of the form `<prefix><digits>..<prefix><digits>` expands into an arithmetic run of levels, at `z + pitch × k`.

| Rule | Error |
|---|---|
| The prefix is the same at both ends | `Cannot read the level range: L1..M3` |
| The numbers ascend | `Cannot read the level range: L3..L1` |
| `pitch:` is required | `A level range requires pitch: (the storey height in mm): L1..L3` |
| `pitch:` only on a range | `pitch is available only on a level range declaration (L?..L?)` |

`h:`, `slab:` and `underground:` are applied identically to every level in the expansion. Where the storey height changes, cut the range and write several lines.

## Ordering, duplicates and overrides {#ordering}

Declaring the same level name twice is an error.

```text
✖ lvdup.muro:line 4: Duplicate level: L1
```

Two differently-named levels at the same z are the error [LVL01](../diagnostics/lvl.md#lvl01) — which one is above the other is undetermined, and the storey height between them is zero.

A span such as `/B1..M2/a` expands over declared levels in ascending z order even across different prefixes.

```muro
grid X 0 3600
grid Y 0 4000
level B1 -3000 h:2400 slab:150
level L1 0 h:2400 slab:150
level M2 3000 h:2400 slab:150
space /B1..M2/a room X1..X2 Y1..Y2
space /out outside:1
boundary /B1/a /out
boundary /L1/a /out
boundary /M2/a /out
```

```text
$ npx tsx src/cli.ts stats sp2.muro
B1
  /B1/a	a	room	14.40 m2
  Subtotal 14.40 m2
L1
  /L1/a	a	room	14.40 m2
  Subtotal 14.40 m2
M2
  /M2/a	a	room	14.40 m2
  Subtotal 14.40 m2
Total 43.20 m2 (indoor floor area)
  room: 43.20 m2
```

Use [`over level`](over-drop.md) to change `h`, `slab` or `underground`. `pitch` is consumed by range expansion and cannot be overridden.

## underground: — being below ground is declared

```muro-part
level B1 -4200 h:3600 slab:600 underground:1
```

`underground:1` declares that the level is below ground; the value is `0` or `1`.

**It is never inferred from the sign of z.** Ground level is a fact about the site; a negative z is a fact about where the origin of the coordinate system was put. Put the origin on the second basement floor and the basements have positive z; put it on the pre-cut ground and above-ground storeys can be negative. Two different facts, written separately.

Record a retaining wall's specification on the [boundary](boundary.md), for example `spec:RC-retaining-wall`. Its topology is independent of `underground:`.

`underground` is emitted into the canonical JSON only when true.

```text
$ npx tsx src/cli.ts json lv.muro
  "levels": {
    "B1": {
      "z": -4200,
      "h": 3600,
      "slab": 600,
      "underground": 1
    },
    "L1": {
      "z": 0,
      "h": 3600,
      "slab": 600
    },
```

## A level with no spaces

A level that carries no space at all is a legitimate declaration. The roof is the usual case, and it acts as **the upper bound of the topmost storey's height check**.

```muro-bad
grid X 0 6000
grid Y 0 8000
level L1 0 h:3600 slab:600
level R 3800 slab:500
space /L1/hall hall X1..X2 Y1..Y2
space /out outside:1
boundary /L1/hall /out
```

```text
✖ roof.muro:line 5: /L1/hall collides into the floor above: ceiling height 3600 + R's slab 500 = 4100 > storey height 3800
```

Delete `level R` and the same file turns green — a ceiling height with nothing above it has nothing to be reconciled against. **Declaring the upper level gives the height check a datum.**

## Declare it before you use it

Declare each level before its use in a path, `level:`, [column](column.md) range, [stack](stack.md) or path span. A later declaration cannot resolve an earlier path.

```muro-bad
grid X 0 3600
grid Y 0 4000
space /L1/a room X1..X2 Y1..Y2
level L1 0 h:2400 slab:150
```

```text
$ npx tsx src/cli.ts check levellate.muro --json
[
 {
  "code": "SUF02",
  "severity": "error",
  "message": "/L1/a has a region, but its level cannot be determined (give it at the head of the path or with level:)",
```

An explicit undeclared level fails with `Undeclared level: level:L9`.

## Surfaces derived from a level

An eligible room takes its ceiling from the effective height. Voids, exterior and semi-outdoor spaces and vertical circulation have none. Write `ceiling:0` on a [space](space.md) for an exposed soffit.

Building mode infers a roof on exposed regions, for example the part of a podium outside a penthouse. A [declared roof or canopy](roof.md) uses `level:` as its reference and its parameters or surveyed faces for its surface.

## slab — floor and roof thickness {#slab}

```text
level <name> <z> [h:ceiling height] [slab:floor build-up] [underground:1]
```

`slab:` gives the floor build-up in millimetres, including structural slab, void and finishes. A [space](space.md) carries the finish name in `floor:` and an `area` may override it locally. [Spatial mode](mode.md) permits omitted slabs and skips roof inference while accepting [declared roofs](roof.md).

### When a floor is generated

A bounded indoor or semi-outdoor space on a level with `slab:` gets a floor from FL − slab to FL, following the derived pieces and [line cuts](line.md). An [area with `floor-z`](area.md#local-elevations) changes the floor elevation locally. A bounded exterior (`outside:1`) gets a slab only within such an area. A void (`void:1`) has no floor. A connected stair, ramp or escalator can cut an [opening in the arrival floor](../form/vertical-runs.md#arrival-floor-and-edge).

```muro
muro 2.1.0
name Floor slabs
unit mm
grid X 0 6000
grid Y 0 4000
level L1 0 h:2700 slab:200
level L2 3200 h:2700 slab:250
level R 6400 slab:250

space /L1/a room X1..X2 Y1..Y2 name:First-floor
space /L2/a room X1..X2 Y1..Y2 name:Second-floor
space /out outside:1
boundary /L1/a /out
boundary /L2/a /out
```

| Surface | Space | z range |
|---|---|---|
| floor | /L1/a | −200 … 0 |
| ceiling | /L1/a | 2670 … 2700 |
| floor | /L2/a | 2950 … 3200 |
| ceiling | /L2/a | 5870 … 5900 |
| roof | /L2/a | 6150 … 6400 |

No roof slab is inferred over `/L1/a` because `/L2/a` covers its entire region. The roof slab over `/L2/a` follows its exposed region.

Without `slab:`, no floors appear on that level. Here [SUF03](../diagnostics/suf.md#suf03) reports the missing floor under `/L2/a`. Its ceiling and roof remain.

```muro-warn
muro 2.1.0
unit mm
grid X 0 6000
grid Y 0 4000
level L1 0 h:2700 slab:200
level L2 3200 h:2700
level R 6400 slab:250
space /L1/a room X1..X2 Y1..Y2 name:First-floor
space /L2/a room X1..X2 Y1..Y2 name:Second-floor
space /out outside:1
boundary /L1/a /out
boundary /L2/a /out
```

```text
⚠ Level L2 has no slab:, so not one floor is generated on this storey
```

An empty level needs no slab. In `check --json` the `message` field for L2 reads as follows.

```text
Level L2 has no slab:, so not one floor is generated on this storey
```

### The height invariant reads the slab of the storey above

Ceiling height plus the slab thickness **above** must fit within the difference between level elevations. Excess triggers [HGT01](../diagnostics/hgt.md#hgt01). A partial void covering less than 99% cannot justify a ceiling spanning storeys ([HGT02](../diagnostics/hgt.md#hgt02)).

```muro-bad
muro 2.1.0
unit mm
grid X 0 6000
grid Y 0 4000
level L1 0 h:3100 slab:200
level L2 3200 h:2700 slab:250
level R 6400 slab:250
space /L1/a room X1..X2 Y1..Y2 name:First-floor
space /L2/a room X1..X2 Y1..Y2 name:Second-floor
space /out outside:1
boundary /L1/a /out
boundary /L2/a /out
```

```text
✖ /L1/a collides into the floor above: ceiling height 3100 + L2's slab 250 = 3350 > storey height 3200
```

[`levels`](../cli/levels.md) reports the remaining plenum above the ceiling.

```text
R	z:6400	slab:250
L2	z:3200	h:2700	slab:250
  ↑ storey height 3200 = ceiling 2700 + slab 250 + 250 left over
L1	z:0	h:2700	slab:200
  ↑ storey height 3200 = ceiling 2700 + slab 250 + 250 left over
```

With a separate roof datum, `levels` also shows the remaining height below that datum.

```text
$ npx tsx src/cli.ts levels lv.muro
R	z:15000	slab:500
L4	z:11200	h:2700	slab:400
  ↑ storey height 3800 = ceiling 2700 + slab 500 + 600 left over
L3	z:7800	h:2700	slab:400
  ↑ storey height 3400 = ceiling 2700 + slab 400 + 300 left over
L2	z:4400	h:2700	slab:400
  ↑ storey height 3400 = ceiling 2700 + slab 400 + 300 left over
L1	z:0	h:3600	slab:600
  ↑ storey height 4400 = ceiling 3600 + slab 400 + 400 left over
B1	z:-4200	h:3600	slab:600
  ↑ storey height 4200 = ceiling 3600 + slab 600
```

### Thickness of an inferred roof slab

Building mode sets the top elevation and vertical thickness of an inferred roof slab as follows.

| | Apex | Thickness |
|---|---|---|
| a level above | that level's z | that level's `slab`, or 200mm |
| no level above | FL + effective ceiling height (0 if undetermined) + 200mm | 200mm |

**Where there is a level above, ceiling height is not read.** So a roof is generated even when no ceiling height can be determined. The roof of `/L2/a` above sits at 6150 … 6400 because level `R` carries z:6400 and slab:250.

A level such as `R` can supply that upper datum and slab thickness even when it holds no spaces. At the top of a building with no upper datum, the zero fallback in the table can leave the inferred slab directly above FL. [SUF01](../diagnostics/suf.md#suf01) reports a missing ceiling height for an indoor space.

For a declared roof, `t:` gives the vertical thickness. Omitting it leaves only the top surface. An explicit outline replaces the inferred roof within its perimeter on the reference storey, including any holes.

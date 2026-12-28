---
title: Vertical circulation — stair / ramp / escalator / lift
mode: reference
---

# Vertical circulation — stair / ramp / escalator / lift

The fragments omit part of the input. See [a complete example](../../../conformance/cases/stair-path/main.muro) for the declarations referenced by the vertical circulation examples.

A direction and a stair space give a complete basic run. The difference between the finished floors and the room dimensions set the step division. Use [named flights](#named-flights-and-landings) for an explicit route or [construction](#optional-stair-construction) to add components.

A space attribute selects the device.

```muro-part
space /L1/st  stair      X1..X2 Y1..Y2 name:階段 stair:N form:return turn:R
space /L1/rmp ramp       X2..X3 Y1..Y2 name:斜路 ramp:E slope:8
space /L1/es  escalator  X3..X4 Y1..Y2 name:エスカレーター escalator:N lane:1200
space /L1/ev  shaft      X4..X5 Y1..Y2 name:昇降機 lift:1
```

| Key | Value |
|---|---|
| `stair:` | Direction of ascent, `N` / `E` / `S` / `W`, or `path` |
| `ramp:` | Direction of ascent, `N` / `E` / `S` / `W` |
| `escalator:` | Direction of ascent, `N` / `E` / `S` / `W` |
| `lift:` | `1` (a lift has no direction) |

On the primary grid, `N` is +Y, `S` is −Y, `E` is +X and `W` is −X. A rectangular range on a [rotated frame](grid.md#rotated-orthogonal-frames) uses the same directions in that frame. On AB, `stair:N` rises along +B, while `stair:E` rises along +A. The flights, landing and lift car follow the frame in plan, section and 3D. For an AB return stair rising along +B, optional `flights:` ranges are A references. The type in the second position (`stair`, `ramp`, `shaft`, …) is open vocabulary used for aggregation; what generates the form is the attribute key.

**One space carries one declaration.**

```text
RUN01  More than one vertical circulation declaration: stair:N ramp:N (one space carries one)
```

## What has to hold for a form to exist

If the declaration does not determine a form uniquely, `check` stops. Five things must hold.

1. Exactly **one** vertical circulation declaration
2. A direction, `path` for a named stair route or `1` for a lift
3. A single rectangular frame for the run
4. A level that can be determined
5. For everything but a lift, **a level above**

```text
RUN02  The value of stair is the direction it rises, N/E/S/W: stair:up
RUN02  The value of lift is 1: lift:2
RUN03  The region of vertical circulation is a single rectangle (a union leaves the step division undetermined): /L1/st
SUF04  No level sits above L3, so no form is generated for /L3/st
```

`SUF04` is a warning; the rest are errors. **A lift has a form even with no level above it** — the car closes within its own level.

Under either [2.0 version spelling](version.md), a [local floor](area.md) sets the departure or arrival
height where it meets the full end of a stair, ramp or escalator.
Connect the receiving room with `stack` or `boundary type:stair` to
[cut its floor](../form/vertical-runs.md#arrival-floor-and-edge).
Each end must meet one elevation across the width. A step across the
end, a cross slope or a nonpositive rise prevents a single flight.
Koyu rejects an inconsistent named flight when reading it and reports
[RUN05](../diagnostics/run.md#run05) for a directional run.

### A room beneath a return stair

In muro 1.6 a return stair can rise over a different room on its departure level. Allocate
the floor to each room as usual. Write `stair:` and `form:return` on the departure space,
and connect it with `type:stair` to its arrival space on the next level.

When the departure floor is a union, the arrival space supplies the rectangular frame for
both flights and their landing. There must be one connected arrival space on that level.
Its single rectangle must reach the same four outer limits as the departure floor and
remain fully covered by the arrival space after any boundary cuts. The room beneath the
flight retains its floor area. A connection alone supplies no direction of ascent.

## form — straight and turning back

```text
form:straight   straight (the default)
form:return     turning back
```

**Only a stair and a ramp turn back.** `form:return` on an escalator or a lift is an error. Use `stair:path` for a curved flight.

```text
RUN05  form is straight / return: form:spiral (for a spiral stair use stair:path with a flight in muro 2.0.0)
RUN05  form:return may not be written on escalator (only a stair and a ramp turn back)
```

`turn:` picks the direction of the turn, and **only the literal `L` means left** — anything else, including nothing, is right (`R`). With `turn:R` the first flight lies on the left of the direction of travel.

## The boarding band

A flight does not begin at the edge of the region. **A boarding band is left at the near end, and that is where the door opens.** Starting at the edge would drive the stair enclosure's door straight into the treads. A straight run leaves the same band at the far end.

```text
form:straight   usable length = full length − entry × 2
form:return     usable length = full length − entry
```

`entry:` defaults to **1100mm**. When that band eats the whole length, no form is determined.

```text
RUN05  The form of the vertical circulation is undetermined: /L1/s (check that the landing does not exceed the full length)
```

### An independent arrival line

In muro 1.8, write `arrival-at:` on the **departure space** of a return stair when its returning flight reaches the upper level at a different longitudinal station from its departure. For example, `stair:N form:return arrival-at:Y1+1900` puts the upper end of the returning flight 1900 mm beyond Y1. On the next storey, the outgoing flight keeps the boarding band from its own stair declaration.

Use a Y reference for north/south ascent or X for east/west ascent. In an AB frame, use B or A respectively. The station must lie within the enclosure on the near side of the intermediate landing. If omitted, the return ends at the departure station. Changing the arrival line adjusts the going and tread of the returning flight. The intermediate landing retains its position and elevation. Floor geometry comes from the floor declarations.

## Dividing the steps

The riser count is the rise divided by the riser limit, rounded up, with a floor of two. The tread is the length of **one flight** divided by the number of gaps between that flight's steps. A turning run has two flights and therefore two treads, and the more cramped one represents it (see [aggregate values](#aggregate-values) below).

```text
risers = max(2, ceil(rise ÷ riser))
riser  = rise ÷ risers
tread  = the length of one flight ÷ max(1, that flight's risers − 1)
  form:straight   one flight = the usable length, and its risers are all of them
  form:return     lower flight = full length − entry − landing; k risers
                  upper flight = distance from the landing edge to the arrival line; risers − k
```

`riser:` is the **upper limit** on a riser in mm, defaulting to **180**. Writing it changes the riser count.

The intermediate landing of a turning run **falls out as the remainder**. Flight length, tread and landing are bound by one equation, and at most two of them can be written. What a designer wants to hold is the comfort of the tread, so by default the remainder is pushed into the landing: the target tread `tread:` (default **300mm**) is taken first and what is left becomes the landing. Write `landing:` instead and the tread becomes the remainder. Derived or written, a landing shallower than the **1100mm minimum** is raised to 1100mm.

The steps split at `k = min(risers−1, max(1, round(risers ÷ 2)))`, and the landing sits at FL + k × riser. Because `round` takes a half upwards, **an odd riser count gives the lower flight one more step**. A turning ramp puts its landing at exactly half the height.

`runs` prints what was derived.

```text
$ koyu runs core.muro
L1→L2	lift	昇降機	/L1/ev
L1→L2	stair	階段	rise 4200mm	return	24 risers of 175mm, tread 300mm	going 6600mm	/L1/st
L2→R	lift	昇降機	/L2/ev
L2→R	stair	階段	rise 4200mm	return	24 risers of 175mm, tread 300mm	going 6600mm	/L2/st
```

## Parallel units — escalators

Only an escalator has parallel units. The nominal width of one unit is `lane:` (default **1200mm**); the count is the width divided by that, rounded down, with a floor of one; one unit is the smaller of the nominal width and width ÷ count; the remainder is split evenly between the two sides.

**The units alternate in direction** — the one beside an up escalator comes down.

`lane:` does nothing on a stair, a ramp or a lift. Their count is always one.

```text
$ koyu runs examples/complex/main.muro
L1→L2	escalator	エスカレーター	rise 6600mm	straight	slope 1/1.5	going 9800mm	/L1/es
```

## Aggregate values

When one run splits into several parts, which part represents it is fixed.

| Value | How it is taken |
|---|---|
| Total horizontal flight length (`going`) | **The first unit only** (both flights of a turning run count) |
| Tread | **The most cramped flight** represents it |
| Slope | **The steepest flight** represents it |

A displaced arrival line can shorten the return flight. Compare both goings.

## The attributes

| Key | Default | What it decides |
|---|---|---|
| `stair:` `ramp:` `escalator:` | — | Direction of ascent (`N`/`E`/`S`/`W`), or `path` for a stair |
| `lift:` | — | A lift (the value is `1`) |
| `form:` | `straight` | `straight` / `return`. Only a stair and a ramp turn back |
| `turn:` | `R` | Direction of the turn. Only a literal `L` means left |
| `flights:` | two equal halves | Two transverse grid ranges for a return stair, in increasing world-coordinate order |
| `entry:` | 1100 | Depth of the boarding band in mm |
| `arrival-at:` | departure station | Longitudinal grid reference of the upper end of a returning stair flight |
| `landing:` | derived | Depth of the intermediate landing in mm (minimum 1100) |
| `riser:` | 180 | **Upper limit** on a riser in mm. It sets the riser count |
| `tread:` | 300 | Target tread in mm, used to derive a turning run's landing |
| `lane:` | 1200 | Nominal width of one unit in mm. Only an escalator reads it |
| `slope:` | — | The denominator of an acceptable slope. **It does not affect the form** — only validation reads it |

`entry:`, `landing:`, `riser:`, `tread:`, `lane:` and `slope:` must all be positive numbers.

In muro 1.6 a return stair may give the transverse ends of both flights, for example
`flights:X1+200..X1+1550,X1+1750..X2-100`. Use X references for north/south ascent
and Y references for east/west ascent. Each range runs from the lower to the higher
coordinate, inside the stair frame. The ranges may touch. The intervening interval
has no treads; the landing spans both flights. This declaration creates no wall.
`turn:` selects the departure flight. Omitting `flights:` divides the frame width equally.

## Named flights and landings

In muro 2.0.0, choose `stair:path` when the walking line or the riser
count of each flight is part of the design. Indent the following rows
under a single rectangular stair space. The order is uphill.

```text
route   = flight (landing flight)*
flight  = "flight" name path "width:" width "risers:" integer
width   = mm | station ("," station)+
station = integer "=" mm
landing = "landing" name path ["z:" level-reference]
```

```muro
muro 2.1.0
grid X 0 6000
grid Y 0 6000
level L1 0 h:2900 slab:200
level L2 3400 h:2900 slab:200
path /one X1+1200,Y1+1000 X1+1200,Y1+3700
path /pad X1+600,Y1+3700 X1+1800,Y1+3700 X1+1800,Y1+4900 X1+600,Y1+4900 X1+600,Y1+3700
path /two X1+1800,Y1+4300 X1+4500,Y1+4300
space /L1/s stair X1..X2 Y1..Y2 stair:path
  flight F /one width:1200 risers:10
  landing M /pad z:L1+1670
  flight G /two width:1200 risers:10
  construction waist:200 rail:900 post:900 curb:60 clearance:2100
space /L2/s stair X1..X2 Y1..Y2
stack s L1..L2 type:stair
space /out outside:1
boundary /L1..L2/s /out
```

Each name is unique within the run. A flight uses an existing
[path](paths.md) as its centre line, with half the width on each side.
Its first and last points locate the first and last risers. A flight
with n risers (2 to 10000) divides the centre line into n − 1 equal
goings. Lines, arcs and cubic curves use the same distance calculation.
The inner and outer edges can have different lengths. A landing uses a
closed path. Both ends of the adjoining flight edge must lie on one edge
of the landing. Each part must fit inside the room. Folded edges and
plan overlaps between different parts are errors. A single flight may
pass above itself under the conditions below.

Start at the departure finish. The next fixed elevation is the next
explicit landing `z` or the finish at the exit. Divide the remaining rise to that elevation equally over the
intervening risers. In this example both goings are 300 mm. The first
flight rises in 167 mm increments and the second in 173 mm increments.
Omitting `z` gives 170 mm throughout.

`form`, `entry`, `flights`, `landing:`, `turn`, `arrival-at`, `riser`
and `tread` on the space conflict with a named route. The route itself
sets the limits of the flights. The vertical boundary still identifies
the arrival space.

## Variable width and spiral stairs

Use `width:1200` for a constant width. To change it along a flight,
give the full width in millimetres at selected risers. The riser numbers
increase strictly from 1 to the last riser, including both ends.
Widths interpolate linearly by distance along the centre line. Both
edges move by half the change. This works on straight and curved paths.

A closed flight or one passing above itself requires a single `flight`,
an upper slab and an explicit `clearance`. The [arrival floor](../form/vertical-runs.md#arrival-floor-and-edge)
must remain under the exit. The upper turn must clear the lower treads.

```muro
muro 2.1.0
grid X 0 4000 8000 12000
grid Y 0 4000 8000 12000
level L1 0 h:3100 slab:220
level L2 4000 h:3100 slab:220
path /coil X3+900,Y3 arc X3,Y3+900 X3-900,Y3 arc X3,Y3-900 X3+900,Y3 arc X3+540,Y3+720 X3,Y3+900
space /L1/coil stair X2+2000..X3+2000 Y2+2000..Y3+2000 stair:path
  flight Coil /coil width:1=1000,7=1200,13=950,19=1250,25=1100 risers:25
  construction waist:160 rail:900 post:940 curb:70 clearance:2100
space /L2/coil stair X2+2000..X3+2000 Y2+2000..Y3+2000
stack coil L1..L2 type:stair
space /out outside:1
boundary /L1..L2/coil /out
```

The three arcs turn through 450 degrees at a radius of 900 mm. The
25 risers give 24 goings of 18.75 degrees each. The going on the
centre line is 294.52 mm. The width at riser 4 is 1100 mm. Tread 10
leaves 2180 mm to the underside of the upper slab. Tread 11 would
leave 2020 mm, so the opening starts there.

## Optional stair construction

Both stair forms accept one nonempty `construction` row in muro 2.0.0.
With no rows, a direction still suffices. No detail definitions are
required. Each option is independent except for the combinations below.
Lengths are positive millimetres.

```muro-part
space /L1/stair stair X1..X2 Y1..Y3 stair:N form:return
  construction waist:180 rail:900 post:1000 curb:70 clearance:2100
```

| Option | Effect |
|---|---|
| `waist` | Vertical thickness below the line through the bottom of each riser and thickness of the landing. Omit it for the stepped underside. |
| `rail` | Height to the top of the sloping handrail above the line through the nosings. Must exceed 40. Includes posts and the return along the landing. |
| `post` | Target pitch of posts, default 900. Requires `rail`. Centres fall on whole treads. |
| `curb` or `wall` | Height of a flight edge above the nosing line. Choose one. The wall is a stair component and creates no room boundary. |
| `side` | `left`, `right` or `both` (default), looking uphill. Requires a rail, curb or wall. |
| `clearance` | Minimum vertical distance requested over the treads and intermediate landings. |

The [form calculation](../form/vertical-runs.md#stair-construction) describes
the solids and clearance limits. Use [stair connections](detail.md#stair-connections)
to add separate drawings or insert local parts in a section.

## The topology is written separately

**A vertical circulation declaration makes a form; it does not join storeys.** Which level connects to which is held by a vertical boundary — `stack`, or `boundary … type:stair`.

```muro-part
space /L1..L2/st stair X1..X2 Y2..Y3 name:階段 stair:N form:return
stack st L1..L2 type:stair
```

**Vertical passability is carried by the single word `stair`.** A stair, a ramp and an escalator have the same topology, so the set of boundary types does not grow; the difference between the devices lives only on the space. A lift shaft is `type:shaft` — continuous, but not passable.

Write the form and leave out the vertical boundary and `check` stays green. It is `koyu validate` that says so.

```text
⚠ [koyu.schematic.run.disconnected] nostack.muro:line 13: /L1/st has a vertical-circulation form but no vertical boundary connecting the levels (write stack or boundary type:stair — the form exists, but the graph cannot pass)
```

## Climbability is not what check guarantees

What `check` says goes as far as "the declaration determines a form uniquely". **Whether that form is comfortable to climb is said by a different surface.**

| Verdict | When it appears |
|---|---|
| `koyu.schematic.stair.proportion` | The derived tread is under 240mm, or 2 × riser + tread falls outside 550–700mm |
| `koyu.schematic.ramp.declared-slope` / `koyu.schematic.escalator.usual-slope` (ramp) | The derived slope is steeper than the 1/N written as `slope:` |
| `koyu.schematic.ramp.declared-slope` / `koyu.schematic.escalator.usual-slope` (escalator) | The derived slope is outside the usual range (about 1/1.7, i.e. 30 degrees) |
| `koyu.schematic.run.disconnected` | The form exists but no vertical boundary joins the levels |

```text
$ koyu validate a.muro
⚠ [koyu.schematic.stair.proportion] a.muro:line 12: Cramped step: /L1/st — derived tread 165mm, 2×riser+tread 515mm (wants tread ≥ 240mm and pace 550–700mm; deepen the shaft along travel, fold it with form:return, or raise riser:)
⚠ [koyu.schematic.ramp.declared-slope] a.muro:line 14: Derived slope 1/0.9 is steeper than the declared 1/12: /L1/rp (lengthen the run or lower the storey height)
⚠ [koyu.schematic.escalator.usual-slope] a.muro:line 15: Derived slope 1/0.9 is outside the usual escalator range 1/2.3–1/1.4 (about 1/1.7 = 30 degrees): /L1/es
```

The thresholds are a coarse copy of Japanese practice and are not frozen. **These are judgements, not guarantees.**

## What reaches the drawings

A plan is the section cut at 1200mm above FL on that level. An ascending run's visible extent follows from comparing the cut with the heights of its parts; a descending run appears in **what its twin ascending run left uncovered**. Nosings are drawn only inside the visible extent, and the cut appears as a single line crossing the full width of the run.

Arrows go one per unit on an escalator, and one each on the departing and the arriving run for a stair or a ramp. Their direction comes from the direction people travel, so **an escalator points the same way on both floors while a stair and a ramp reverse on the upper one** — the machine's direction is fixed and the person's changes with the floor.

In three dimensions a stair flight of k risers carries **k−1 treads** (the top step is received by the floor above), a ramp is one inclined slab, an escalator is **one slab plus two balustrades per unit**, and a lift car is a box of **constant height regardless of the storey height**. The balustrade dimensions are in [form/constants.md](../form/constants.md).

## A complete example

```muro
muro 2.1.0
name 階段室のある小さなコア
unit mm

grid X 0 2800 5600 12000
grid Y 0 2000 8600

level L1 0 h:3600 slab:600
level L2 4200 h:3600 slab:600
level R  8400 slab:500

space /L1..L2/hall   hall   X1..X4 Y1..Y2 name:ホール lease.category:common
space /L1..L2/st     stair  X1..X2 Y2..Y3 name:階段 lease.category:common stair:N form:return turn:R
space /L1..L2/ev     shaft  X2..X3 Y2..Y3 name:昇降機 lease.category:common lift:1
space /L1..L2/office office X3..X4 Y2..Y3 name:事務室 lease.category:exclusive

space /out name:外部 outside:1

boundary /L1..L2/st /L1..L2/hall t:180 spec:RC
  door w:900 name:D1
boundary /L1..L2/ev /L1..L2/hall t:180 spec:RC
  door w:1100 name:D2
boundary /L1..L2/office /L1..L2/hall t:100 spec:LGS
  door w:900 name:D3

boundary /L2/hall /out edge:S t:200
boundary /L1..L2/hall /out edge:W t:200
boundary /L1..L2/hall /out edge:E t:200
boundary /L1..L2/st /out edge:W t:200
boundary /L1..L2/st /out edge:N t:200
boundary /L1..L2/ev /out edge:N t:200
boundary /L1..L2/office /out edge:N t:200
boundary /L1..L2/office /out edge:E t:200

boundary /L1/hall /out edge:S t:200
  door w:1800 name:E1

stack st L1..L2 type:stair
stack ev L1..L2 type:shaft
```

```text
$ koyu check core.muro
✔ Consistent — 9 spaces / 28 boundaries
  Structural consistency only — architectural validity is what koyu validate says, separately

$ koyu validate core.muro
✔ Nothing caught by validation (this is a judgement, not a guarantee about the composition)
```

The stair's region is 2800 × 6600mm and the rise is 4200mm. Taking the 1100mm boarding band off leaves 5500mm; a target tread of 300mm leaves a 2200mm landing as the remainder, so each flight is 3300mm, the 24 risers come out at 175mm, and the tread is 300mm. **None of those numbers is written anywhere.**

## See also

- [stack](stack.md) — declaring relations across storeys at once, and span expansion
- [space](space.md) — declaring spaces, regions and paths
- [boundary](boundary.md) — boundary types, horizontal and vertical
- [koyu check](../cli/check.md) — the gate that asks whether a form is determined
- [koyu validate](../cli/validate.md) — the judgement on climbability

---
title: area — an uncounted subdivision and component host
mode: reference
---

# area — an uncounted subdivision and component host

See [a complete example](../../../conformance/cases/syntax-area-json/main.muro) for the surrounding declarations.

```muro-part
space /L1/hall hall X1..X2 Y1..Y2 name:Entry-hall floor:Oak
  area X1..X1+1800 Y1..Y2 name:Entry floor:Mortar
```

`area <region> [attributes...]` is written indented directly under a [space](space.md) and is an **uncounted subdivision**. A change of floor finish inside a room, the extent of an entrance slab, a fixed furniture zone — anything that holds an extent without dividing the room — belongs here.

## The isolation rule

An `area` is not a room. **It appears in no area total, no room count and no graph.**

- Gross floor area comes from the parent space's region. No number of `area` lines raises or lowers it.
- Adjacency and passage belong to the parent space. An `area` cannot carry a [boundary](boundary.md), and no door or window can be placed on one.
- It appears in neither the zone totals nor any [`stats --by`](../cli/stats.md) grouping.

An area may also host one component asset. That adds a placed footprint to `Form`; it still adds
no room, boundary, passage or counted area. The moment you want to count what you are dividing,
the answer is not an `area` but two `space` lines — make the parent a [zone](zone.md) and put
spaces with regions beneath it.

## Region

A rectangular `area` uses one pair of ranges on the primary grid or a
[rotated frame](grid.md#rotated-orthogonal-frames). Its footprint follows
the four grid intersections, including on a skew grid. Use separate
areas for multiple extents. In muro 2.0.0 an area can span a seam
between adjacent ranges of its host. Its full footprint must stay inside
the derived perimeter and clear of holes.

Muro 2.0.0 also accepts a polygon or a declared [path](paths.md).
The extent comes first. Pick exactly one of these forms.

```text
Area = "area" (RangePair | "cell:" Ring | "path:" Address) { Attribute }
Ring = GridPoint ";" GridPoint ";" GridPoint { ";" GridPoint }
```

A `cell` lists the corners of a simple polygon, using the same grid
intersections as a [space](space.md#grid-intersection-cells). A path
can join straight segments, circular arcs through grid points and cubic
curves. Each curved span ends on the grid or at a numeric knot inside
a cubic sequence. The last point connects to the first by a straight
edge unless the path already closes. Crossings and zero area are errors.
The same footprint sets the finish, the extent of a height change and
the line drawn in plan. A component uses the world X and Y bounds of a
polygon or path for placement. Its footprint must fit the actual region.

```muro
muro 2.1.0
grid X 0 4000
grid Y 0 4000
axis D1 X1,Y1 X1+1000,Y1-1000
axis D2 X2,Y1 X1,Y2
axis D3 X2,Y2 X2+1000,Y2-1000
level L1 0 h:3000 slab:200
level R 4000 slab:200
space /out outside:1
path /bay X1+500,Y1+1000 X2-500,Y1+1000 arc X1+2000,Y1+500 X1+500,Y1+1000
space /L1/a room X1..X2 Y1..Y2
  ceiling D1,L1+3000 D2,L1+2700 D3,L1+3000
  area cell:X1,Y1;X2,Y1;X2,Y2 name:ramp floor-z:"D1,L1 D2,L1+200 D3,L1"
  area path:/bay name:drop ceiling-z:L1+2300
boundary /L1/a /out
```

The ramp covers the triangle on the X ≥ Y side of the room. Its crest
lies on D2, where X + Y is 4000 mm. The ceiling follows the same three
axes except inside the circular segment, where it drops to 2300 mm.

Spilling outside the parent's region is the warning [SEG02](../diagnostics/seg.md#seg02). The test is made against the **derived** region rather than the declared cells, so a finish placed on the part that a [drawn line](line.md) cut away is caught here.

An `area` cannot be written on a space with no region (an `exterior`, say). That one is an error.

```muro-bad
grid X 0 3600
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/hall hall X1..X2 Y1..Y2
  area X1..X2 Y1-2000..Y2 name:Overhang
space /out outside:1
  area X1..X2 Y1..Y2 name:Overflow
boundary /L1/hall /out
```

```text
$ npx tsx src/cli.ts check a2.muro --json
  "code": "SEG02",
  "severity": "warning",
  "message": "The area spills outside the region of /L1/hall",
  "code": "SEG01",
  "severity": "error",
  "message": "An area cannot be written on /out, which has no region",
```

## Attributes

The following keys may be written on an `area`, plus any namespaced key containing a dot. A key
in neither category is the error [ATT03](../diagnostics/att.md#att03).

| Key | Tier | Meaning |
|---|---|---|
| `name:` | interpreted | The subdivision's name. **It must be unique within its space** |
| `floor-z:` | interpreted | Local floor elevation or a quoted floor profile |
| `ceiling-z:` | interpreted | Local ceiling underside as a level reference or quoted profile |
| `floor:` | carry | Floor finish, overriding the parent space's `floor:` over this extent |
| `spec:` | carry | The name of the thing. Carried, never interpreted |
| `asset:` | interpreted | The name of a `component` asset placed by this area |
| `align-x:` | interpreted | `min` / `center` / `max`; default `center` |
| `align-y:` | interpreted | `min` / `center` / `max`; default `center` |
| `offset-x:` | interpreted | Millimetres added along model +X; default `0` |
| `offset-y:` | interpreted | Millimetres added along model +Y; default `0` |
| `rotate:` | interpreted | Degrees counter-clockwise from the first axis of the area’s frame, in `0 <= rotate < 360`; default `0` |
| `<namespace>.<key>:` | carry | Anyone may write a dotted key, and core gives its content no meaning at all |

Neither `h:` nor `daylight:` can be written. An `area` is not a room, so it does not carry a room's attributes.

```text
✖ ar.muro:line 5: area (/L1/a) carries daylight:, which is not in the ledger (check the spelling, or add a namespace if the value is only carried — e.g. acme.daylight:1)
```

### Local elevations

In muro 2.0.0 write a named `area` directly under a bounded space. The
level must have a positive `slab`. Use a level name, optionally followed
by a signed offset in millimetres. The elevation is the **named level's
z plus the offset**. For example, at L2 = 4600, `L2-400` means 4200.
The value is independent of the neighbouring area or the current floor
finish. A dotted key such as `plan.offset` only carries information.

| Host | `floor-z` | `ceiling-z` |
|---|---|---|
| Indoor room with a ceiling | Finished floor elevation, or an [area profile](paths.md#supported-combinations) on ordinary or fitted storeys | Underside of a local ceiling |
| Indoor stair, ramp or escalator departure space | Finished floor, including the boarding strip | Unavailable |
| Bounded exterior with `outside:1` | A slab only in the assigned footprint | Unavailable |
| Semi-outdoor space | A local change to the existing floor | Unavailable |
| Void or unbounded exterior | Unavailable | Unavailable |

An indoor area requires a resolved room height. An ordinary room also
needs a ceiling. A [stair, ramp or escalator](vertical-circulation.md)
can take a floor change without a ceiling. A lift cannot.
A double-quoted [profile or plane](paths.md#supported-combinations)
can supply either supported face. A floor profile on an exterior or
semi-outdoor area carries the slab underside parallel to its finish,
including the horizontal spans between equal-height stations.
A level finish replaces any underlying room profile inside the area.
Koyu clips the plan to the part of the room where the floor is at or
below the cut and the ceiling is strictly above it.
A raised floor adds build-up. A lowered floor carries the level's slab
thickness down with it. A local ceiling may drop below the room underside
or meet it. At every point it must remain above the finished floor.
One area can assign both faces. Two elevation areas can overlap only if
they change different faces. Every elevation area must fit inside the
derived space. [GEO03](../diagnostics/geo.md#geo03) reports invalid
surface geometry.

#### A lowered floor and the ceiling beneath it

```muro
muro 2.1.0
grid X 0 2000 4000
grid Y 0 3000
level L1 800 h:2900 slab:170
level L2 4600 h:2600 slab:170
space /L1/store room X1..X3 Y1..Y2
  area X2..X3 Y1..Y2 name:soffit ceiling-z:L1+2000
space /L2/hall hall X1..X3 Y1..Y2
  area X2..X3 Y1..Y2 name:front floor-z:L2-1600
space /out outside:1
boundary /L1/store /out
boundary /L2/hall /out
```

The upper floor is at 3000 and its underside at 2830. The lower ceiling
is at 2800. Its board meets the slab at 2830. The floor and ceiling on
the other side of X2 keep their original heights. [HGT01](../diagnostics/hgt.md#hgt01)
reports a crossing with the lower ceiling. On ordinary and fitted storeys
the floor can displace the plenum only over their intersection. The
finished underside and the board thickness stay fixed. A roof lining
keeps its declared thickness at a local drop. The [opening check](../diagnostics/opn.md#opn13)
also tests the full frame footprint against the local finishes.

#### An exterior platform and a semi-outdoor floor

```muro
muro 2.1.0
grid X 0 3000 6000 9000
grid Y 0 4000
level L1 55300 slab:150
space /L1/yard terrace X1..X2 Y1..Y2 outside:1
  area X1..X2 Y1..Y2 name:deck floor-z:L1+1100
space /L1/bay terrace X3..X4 Y1..Y2
  area X3..X3+1000 Y1..Y2 name:step floor-z:L1+200
space /out outside:1
boundary /L1/bay /out type:open
```

The exterior slab spans 56250 to 56400. The open boundary makes the bay
semi-outdoor. Its first metre has a floor at 55500, the rest at 55300.
Neither floor needs `h`. Both omit the ceiling and the air volume.

### The name is the identity

When an `area` carries a name, that name becomes **the only way to point at that subdivision inside its space** — it is what the set edits of composition look it up by. A duplicated name within one space is therefore the error [UID04](../diagnostics/uid.md#uid04).

```text
✖ s4.muro:line 6: Duplicate area name within space /L1/a: Entry (s4.muro:line 5, s4.muro:line 6) — the name is what identifies it inside its container
```

An `area` with no name claims no identity and is not in the population of that check.

## Component placement

```muro-part
asset WASHING-MACHINE component w:640 d:640 plan-svg:./svg/washing-machine.svg

space /L1/laundry utility X1..X2 Y1..Y2
  area X1+200..X1+1100 Y1+200..Y1+1100 name:washing-machine-pan asset:WASHING-MACHINE
```

The named area is the sole placement frame. There is no second absolute-position declaration.
Changing the area moves its component with it, and the pair `(parent space path, area name)` is
the instance identity.

Alignment uses the axes of the area’s frame. `min`, `center` and
`max` refer to the bounds of the area on each axis. Offsets are applied after alignment. A
positive `offset-x` moves along +X and a positive `offset-y` along +Y. Positive rotation is
counter-clockwise from +X for a primary-grid area or from +A for an AB area.

The rotated component footprint must remain inside the host rectangle and the derived region of
its parent space. It is [CMP02](../diagnostics/cmp.md#cmp02) when either containment fails. koyu
does not resize the asset, choose another alignment or rotate it automatically. A missing name,
an undefined or wrong-kind asset, or an invalid placement value is
[CMP01](../diagnostics/cmp.md#cmp01).

An area used only as a component host is not printed as a dashed subdivision in `koyu plan`.
Writing `floor:` or `spec:` keeps the subdivision visible because it also describes a finish or
another written extent.

## The indentation rules

- **Indentation is one level deep and never nests.** Nothing can be indented under an `area`.
- An `area` belongs to the `space` line immediately above it. Any unindented line in between ends that association.
- An `area` written under a `space` that expands over a level span is attached to every expanded space.
- It cannot be written on a [band](band.md) member. A member's region is derived, so an extent inside it cannot be written in advance.

```text
✖ b9.muro:line 6: area may not be written on a band member (its region is derived — write a room that needs area by position)
```

A room that needs an extent inside it is written by position, not by band.

## Canonical JSON

The parent space records `areas` in [canonical order](../json/schema.md).
A range pair gives `at`, a polygon gives `cell` in canonical corner order,
and a curve gives `path` with the declared address. The sampled points
are derived geometry.

```muro
grid X 0 3600
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/hall hall X1..X2 Y1..Y2 name:Entry-hall floor:Oak
  area X1..X1+1800 Y1..Y2 name:Entry floor:Mortar
space /out outside:1
boundary /L1/hall /out
```

```text
$ npx tsx src/cli.ts json a1.muro
  "spaces": {
    "/L1/hall": {
      "type": "hall",
      "at": [
        "X1",
        "Y1",
        "X2",
        "Y2"
      ],
      "attrs": {
        "floor": "Oak",
        "name": "Entry-hall"
      },
      "areas": [
        {
          "at": [
            "X1",
            "Y1",
            "X1+1800",
            "Y2"
          ],
          "attrs": {
            "floor": "Mortar",
            "name": "Entry"
          }
        }
      ]
    }
  },
```

## The counterpart on a boundary

Where a finish changes along a boundary, the counterpart is `seg`: the stretch where a wall turns to glass, or where the dado is a different material. Where it goes and what governs it is in [seg](boundary.md#seg). `area` holds an extent inside a room; `seg` holds an interval along a boundary.

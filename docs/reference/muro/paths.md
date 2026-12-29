---
title: Paths and surface elevations
mode: reference
---

# Paths and surface elevations

See [a complete example](../../../conformance/cases/paths/main.muro) for the surrounding declarations.

A `path` here describes geometry. See [space identity](space.md#path--identity) for addresses and [`doors`](../cli/doors.md) for circulation routes.

## Straight and curved segments

Muro 2.0.0 uses the same segment grammar for a building path and a local drawing. The parent supplies the coordinate system and decides whether to close the path.

```text
Chain(P)   = P Step(P) { Step(P) }
Step(P)    = P | "arc" P P | "cubic" P P P
Path       = "path" Address Chain(BuildingPoint)
BoundaryLine = "line" (Address | Chain(BuildingPoint)) [ "z:" LevelRef ]
Drawing    = ("plan" | "section") ("line" | "part") Id Material Chain(DetailPoint)
Profile    = ("floor" | "ceiling") Stations
Stations   = StationHeight StationHeight { StationHeight } | PlanePoint PlanePoint PlanePoint
PlanePoint = GridPoint "," LevelRef
AreaFloor  = "floor-z:" (LevelRef | Quote Stations Quote)
AreaCeiling = "ceiling-z:" (LevelRef | Quote Stations Quote)
Quote      = U+0022
StationHeight = (GridRef | AxisName) "," LevelRef
BuildingPoint = GridPoint | Number "," Number
GridPoint  = GridRef "," GridRef
LevelRef   = LevelName [ SignedOffset ]
```

A single point continues straight from the previous endpoint. An arc consumes a through point and an endpoint. A cubic consumes two control points and an endpoint. A new segment starts exactly at the preceding endpoint. A [detail](detail.md) supplies named points or pairs of length expressions. A part or a path used as an [area outline](area.md#region) closes its last edge automatically. The reader rejects malformed chains, collinear circular points and zero-length straight marks. Straight-sided parts also require nonzero area and no proper crossings.

## Building paths

A named path supplies geometry. Its address is separate from a [space path](space.md#path--identity). Declare the path before its uses. The first and last points are grid intersections. The next grid endpoint completes a chord. In a cubic, control points and intermediate numeric endpoints use millimetres in that chord's frame. Its origin is the first grid intersection, positive x points towards the last intersection and positive y points left. A numeric knot keeps the current frame. Each grid endpoint starts the next frame. The source retains those coordinates and the named reference.

```muro
muro 2.1.0
grid X 0 6000
grid Y 0 4000
level L1 0 h:2600 slab:200
level R 3300 slab:180
path /front X1,Y1 cubic 2000,-800 4000,-800 X2,Y1
space /L1/a room X1..X2 Y1..Y2
space /out outside:1
boundary /L1/a /out edge:S t:200
  line /front
  window w:1200 h:1400 sill:650
boundary /L1/a /out edge:N
boundary /L1/a /out edge:E
boundary /L1/a /out edge:W
```

A plain [two-point line](line.md) cuts the written allocation as before. A path reshapes an existing boundary run. Its endpoints must meet the corresponding grid run. A path can continue across several runs that meet it at their endpoints. Multiple levels can use the same path. For a diagonal chord the endpoints supply the two-point allocation cut. The curved run then replaces that chord on both sides. Opening centres and widths follow curve length. Reversing the source chord also reverses its local basis. The area uses the integral of y against x. The plan and vertical views use lower and upper body rings. Curve subdivision is internal to body generation.

## Surface references

A `floor` or `ceiling` child gives either an ordered profile or a plane.
An ordered profile uses one family of [grid lines](grid.md).
Choose X, Y or one family of a rotated frame. Stations increase in that
family's coordinates. On a skew grid, Y is the intercept at the first X
line. On a frame AB, A and B are distances along the two local directions
from the frame origin.

Alternatively, use two or more parallel named axes. Write the axes in
order across the room or area. The first has coordinate zero. The
positive direction is perpendicular to it, towards the last axis.
Reversing the defining points of an axis leaves the slope unchanged.
For example, `floor D1,L1 D2,L1+300 D3,L1` has a fold on D2.
A profile cannot mix named axes with a grid family, repeat a station,
or use intersecting axes.

Project all corners of the written allocation onto the chosen coordinate.
The first and last stations must match the minimum and maximum, before
a boundary cut or curve. Each height is a level name with an optional
signed offset in mm. Koyu interpolates linearly between stations and
holds the end height beyond the span. Floor profiles must stay above the
slab underside.

On the space, choose one source for the ceiling. A `ceiling` profile or
`ceiling-z` gives the underside. A ceiling detail, `h` on the space and
`ceiling:0` are the other choices. A floor profile can coexist with a
ceiling profile, including on the other axis. A named [area](area.md#local-elevations)
overrides the room face inside its footprint. A constant `floor-z` at the
storey level makes a flat landing in a sloping floor.

Write two or more boundary lines with `z:` in ascending order. The lower station coincides with the base run. Use `bottom LevelRef` and `top LevelRef` for vertical limits, or `top /roof/name` for the intersection with the underside of a roof. A [roof](roof.md) accepts a level reference in place of a numeric relative elevation in a face vertex, `eave-z` or `high-z`. Numeric elevations retain the roof's level as datum.

For example, the first station below defines a curved run. At R each point has moved 850 mm in negative Y. The upper chord does not flatten the curve.

```text
  line X5,Y4 cubic 2800,480 6800,480 X6,Y4 z:L5
  line X5,Y4-850 X6,Y4-850 z:R
```

The following boundary has a cubic base, a circular intermediate
section and another cubic at the upper level. Openings and specification
bands follow the same height stations.

```muro-part
boundary /L1/h /out edge:S
  line X1,Y1 cubic 2000,-800 4000,-800 X3,Y1 z:L1
  line X1,Y1-100 arc C+700,Y1-900 X3,Y1-100 z:L1+1500
  line X1,Y1+300 cubic 2000,-400 4000,-400 X3,Y1+300 z:L2
  seg w:1400 from-start:800 spec:band
  window w:1500 h:1500 sill:600
```

## Supported combinations

An ordinary room can have a floor or ceiling profile while the building
has multiple independent roofs. The allocation can use a range, a
`+` union of ranges or a [cell](space.md#grid-intersection-cells)
with optional holes. The profile applies only inside the resolved
perimeter. A void above the room leaves the profile on the room floor.

For slopes in two directions, write exactly three non-collinear grid
intersections with elevations. The plane passes through all three
points and continues across the allocation. A fourth corner may be
higher than any anchor. Koyu includes that height when checking
clearance. In the canonical profile the grid field retains both names,
separated by a comma. Use the same syntax in a quoted area value.

```muro
muro 2.1.0
grid X 0 3000
grid Y 0 4000
level L1 0 h:3100 slab:150
level R 4000 slab:180
space /L1/a room X1..X2 Y1..Y2
  floor X1,Y1,L1 X2,Y1,L1+300 X1,Y2,L1+80
  ceiling X1,Y1,L1+2650 X2,Y1,L1+2850 X1,Y2,L1+2550
  area X1..X2 Y1..Y2 name:drop ceiling-z:"Y1,L1+2450 Y2,L1+2300"
space /out outside:1
boundary /L1/a /out
```

At X2,Y2 the floor is 380 mm above L1. The local ceiling finish is at
2300 mm and the construction above it ends at 2780 mm. The same
profile can stop at a smaller area boundary.

For a bounded floor or ceiling, use `floor-z` or `ceiling-z` with the same
station pairs in double quotes on a named area. The stations
span the area in the chosen direction. Its footprint limits the width. A room-wide profile
would also change the floor at openings outside that width.

```muro
muro 2.1.0
grid X 0 2000 6000 8000
grid Y 0 1000 3000 4000
level L1 12800 h:2600 slab:170
level R 16600 slab:170
space /L1/hall hall X1..X4 Y1..Y4
  area X2..X3 Y2..Y3 name:ramp floor-z:"X2,L1+400 X3,L1+10"
space /out outside:1
boundary /L1/hall /out
roof /east level:L1 type:flat eave-z:3700 t:200
  outline X2,Y1 X4,Y1 X4,Y4 X2,Y4
roof /west level:L1 type:shed eave-z:3400 high-z:3700 rise:+X t:200
  outline X1,Y1 X2,Y1 X2,Y4 X1,Y4
```

The ramp runs from 13200 to 12810. At X2+2000 the floor is at 13005
between Y2 and Y3 and at 12800 on both sides. For a room-wide slope
replace the area line with `  floor X1,L1+400 X4,L1+10`. The roof
declarations stay the same.

### Fitted storeys

Wall paths, height stations, explicit wall limits, roof trim, lining or a
surface net require a shared fit. A room profile on a stair or shaft
boundary host, or on a host without an ordinary ceiling, also uses the
fitted builder. The same allocations, room profiles and area
profiles apply here. A building can combine circular, cubic, straight
and inclined runs across rooms and levels. Use a slab and room height
at each occupied level. The [plan](../form/plan.md) and
[section](../form/section.md) read the same resolved boundaries and
room surfaces.

```muro
muro 2.1.0
grid X 0 6000
grid Y 0 4000
frame AB at:X2,Y1 angle:30 A:0,3000,6000 B:0,2000,4000,8000
level L1 0 h:2800 slab:200
level R 4200 slab:180
space /out outside:1
space /L1/hall room A1..A3 B1..B3
  floor A1,L1 A2,L1+300 A3,L1
  ceiling B1,L1+3000 B2,L1+2700 B3,L1+3000
  area A1+500..A2-500 B1+500..B2-500 name:strip floor-z:"A1+500,L1+100 A2-500,L1+200"
space /L1/back room cell:A1,B3;A3,B3;A3,B4;A1,B4
boundary /L1/hall /L1/back
  line A1,B3 cubic 2000,800 4000,800 A3,B3 z:L1
  line A1,B3-300 A3,B3-300 z:R
boundary /L1/hall /out
boundary /L1/back /out
```

On the A2 section the floor is at 300 mm. The ceiling reaches its low
point at B2, 2000 mm from B1 and 2700 mm above L1. The wall moves
300 mm towards B1 at R. At L1 the cubic transfers 2.4 m² from the
back room to the hall, giving areas of 21.6 and 26.4 m² respectively.

- A run can mix circular, straight and cubic spans. Arc through points use a grid intersection or a local pair in the chord frame. A sharp corner uses the intersection of the two offset tangents. Its chord can run in either direction along X, Y or a diagonal. Use nonzero endpoint tangents that do not point back along the span. Each wall strip must have positive width without folding. The body builder subdivides curves internally with a 0.45 mm flatness criterion and adds stations at the jambs. Reused curved spans share these stations across levels so different opening positions do not separate the two perimeters.
- An inclined run can have a different path at each station. Each endpoint can move normal to the base chord. Bare endpoints retain the base shape with the endpoint displacements interpolated by length. At each station the offset faces follow the displaced tangent. At a corner they meet at the intersection of the two offset tangents. A displacement that collapses a tangent or reverses the path at a corner fails. To give the station a different shape, use an inline chain or a named path. Koyu pairs equal fractions of length on the paths, interpolates positions and face offsets linearly in height and continues the end slopes to the limits. An intermediate height must clear the finished floor and ceiling over each crossed room cell. Keep the last intermediate station below the following lining and the roof underside. Separate runs can meet the same [roof](roof.md). Walls on the roof level extend to its underside unless a separate upper limit is given.
- A roof lining follows the underside except where a room has an independent ceiling profile, elevation or bound ceiling. The lining can cover the upper end of a void. It stops at semi-outdoor rooms, departures of vertical runs, the lower end of a void and spaces with `ceiling:0`. A local drop must fit below the lining.
- A fitted storey accepts adjoining and vertically separated [roofs](roof.md#roofs-on-fitted-storeys), projected holes, partial cover and a trim on any of the four sides. Use complete faces and positive thickness.
- A void with no room height or explicit roof retains its rim and the inferred roof over its exposed area. Koyu omits the upper air volume in that case.
- In a room without an explicit roof, the inferred roof covers the part left exposed by the resolved spaces on all higher levels. A setback needs no split in the lower room.
- A [void](boundary.md) can cross multiple lower rooms and a lower room can meet several voids. Declare each vertical relation. The upper and lower allocations are independent. Any side of the upper opening can follow a curved run on the primary grid or a rotated frame. An extension beyond the written rim needs coverage by the linked lower rooms. Inside the opening the lower volume reaches the upper level. The rest of a partial opening keeps the lower room ceiling. When a fully aligned opening narrows along a curved side, the volume there stops at the projecting slab underside. Both plans use the same upper outline. At stair, ramp and escalator arrivals the floor excludes the footprints of the run parts. Return stairs accept all four directions, both turns and a separate arrival station.
- Opening widths, centre intervals and end gaps use the length along the selected run at the storey datum. A width can exceed the straight distance between the grid endpoints. Opening centre ratios clamp to keep the full width on the resolved path. End gaps retain their written distances. An uncounted [seg](boundary.md#seg) uses the same datum stations and follows the cut height.
- Beams and foundations retain their own coordinates, including references to secondary frames. [GEO03](../diagnostics/geo.md#geo03) reports incompatible geometry.

Grid holes, structural outlines and surveyed site polygons keep their own straight edges. Local drawings allow mixed sequences of all three segment kinds.

## IFC export

The separate IFC exporter accepts a stepped room made from height regions
on ordinary storeys. The regions form one space with separate floor and
ceiling elevations per cell. A Form with `storeys` uses a different set of
bodies for walls and slabs. The exporter reports an unsupported building
before writing a file in that case. It also refuses ordinary cells with
per-vertex slab heights. This includes a ramp inside a named area.

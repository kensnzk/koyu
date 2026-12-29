---
title: Local details and shared dimensions
mode: reference
---

# Local details and shared dimensions

The `detail` fragments omit surrounding declarations. See [a complete example](../../../conformance/cases/detail-opening/main.muro).

Choose [standalone parts](#standalone-parts), [opening projections](#opening-projections) or [elevations](#opening-elevations). For placement, use [host coordinates](#host-coordinates) and [contacts](#contacts-between-elements). For drawing output, see [plan replacement](#local-replacement-in-a-plan) and [section replacement](#local-replacement-in-a-building-section).

From muro 2.0.0 a `detail` defines local drawing instructions and selects dimensions for openings, ceilings or [wall connections](#wall-connections). All local views use millimetres. An opening instance still gets its placement from a boundary. An individual space can use a ceiling point independently of any opening.

```muro
muro 2.1.0
grid X 0 4800
grid Y 0 3600
level L1 100 h:3000 slab:200
detail A
  let span 1600
  plan point L 0,0
  plan point R span,0
  section point S 0,700
  section point H 0,2200
  section point C 0,2600
  bind opening width:R.x-L.x bottom:S.y top:H.y
  bind ceiling height:C.y
  plan line axis glass L R
  plan dim width L R -120
  section line axisZ glass S H
  section part seat metal S 0,S.y-20 arc 10,S.y-30 20,S.y-20 20,S.y
  section line surface board C 180,C.y
  section note tag C 120,C.y+60 "C1"
space /L1/r room X1..X2 Y1..Y2 detail:A
space /out outside:1
boundary /L1/r /out edge:S
  window detail:A
boundary /L1/r /out edge:N
boundary /L1/r /out edge:W
boundary /L1/r /out edge:E
```

## Standalone parts

In muro 2.1.0 a `detail` without a binding or a `joint` qualifier describes
a standalone part or assembly. It needs at least one closed `part`.
It can include local plan, section and elevation paths, lengths, points,
dimensions and notes. It cannot read a host, match a wall, replace a cut
or set an opening extent. A standalone detail gives no dimensions to
a window, door or room. It adds a definition to `Form.details` and no
placed parts or building bodies.

Print the part with `detail Bead 1/1 view:section` in a [drawing set](../drawing.md).
The source can contain just a version and the part definition. To use
the same file in a building, put the definition in a shared layer and
import it in each entry.

```text
Placement = "use" Local Earlier PartId "at:" Point [ "angle:" Degrees ] [ "mirror:" ("x" | "y") ]
```

Declare a point in the receiving plan, section or elevation before the
placement. `at` maps the local origin of an earlier standalone section
part to that point. A joint can use a host expression for the point.
Negate the specified coordinate before rotating counterclockwise about
the origin. Angles accept signed decimal degrees. Options may appear in
any order. An explicit angle or reflection replaces both defaults. With only `angle:0`, the part has no rotation or reflection. The `at` argument takes a local point name, never a building coordinate pair.
Without an opening binding the defaults are zero degrees and no reflection.

```muro
muro 2.1.0
detail Strip
  section part P metal 0,0 10,0 10,2 0,2
detail Assembly
  plan point O 20,5
  use strip Strip P at:O mirror:y angle:90
  plan dim full strip.p1 strip.p2 3
```

After a plan and section `bind opening`, using one of its four points
without either option selects the following orientations. Profile x is
depth and profile y points into the opening. Use `angle:0` to keep the
source axes even at a jamb.

| Role | Output | Coordinates for a profile vertex (x, y) |
| --- | --- | --- |
| Left A | plan | (A.x + y, A.y + x) |
| Right B | plan | (B.x − y, B.y + x) |
| Sill C | section | (C.x + x, C.y + y) |
| Head D | section | (D.x + x, D.y − y) |

```muro
muro 2.1.0
detail Bead
  section part P metal 2,-4 8,-4 8,6 2,6
  section dim depth P.p1 P.p2 -5
  section note label P.p3 24,20 "Profile only"
detail Bay
  plan point A 40,10
  plan point B 1440,10
  section point C 10,650
  section point D 10,2200
  plan line width metal A B
  section line height metal C D
  bind opening width:B.x-A.x bottom:C.y top:D.y
  use west Bead P at:A
  use east Bead P at:B
  use lower Bead P at:C
  use upper Bead P at:D
  section dim span lower.p3 upper.p3 -100
```

Each placement retains its material, curves and vertex order. The
receiving view can refer to the placed vertices, as in the span above.
The source dimensions, notes and other views remain on the part sheet.
A placement stays local to that cut, like an inline part. It supplies
no span, end treatment or corner joint. The [plain use instruction](#reusing-parts-and-lengths)
still imports a length or the selected part's projections without an
anchor. The receiving detail still controls the allowed views. A stair joint accepts plan and section. A ceiling group accepts section only.

## Opening projections

In muro 2.1.0 a `part` block in an opening with plan and section anchors
can supply one profile. The effective width runs between the two bound
plan stations. The bound sill and head set the height.

```text
  let width host.width
  let base host.sill
  plan point L 0,0
  plan point R width,0
  section point S 0,base
  section point H 0,base+3350
  bind opening width:R.x-L.x bottom:S.y top:H.y
  plan line axis metal L R
  section line edge metal S H
  part pane glass
    section -16,base -8,base -8,H.y -16,H.y
  plan dim span pane.p1 pane.p2 -80
```

For `w`, `h` and `sill`, the placement supplies each input before
the asset. The usual height and sill defaults apply to missing values.
`host.width` requires a written width. `host.height`, `host.sill` and
`host.head` read the input height, bottom and their sum. These inputs
are evaluated before `bind opening`. The binding sets the final opening,
so a fixed dimension wins over either input. Differences from written
dimensions produce [OPN14](../diagnostics/opn.md#opn14).

When a dimension combines an opening input with `host.t` or `host.half`,
the opening and its detail use the same wall thickness. A joint's
`bind t` supplies it before the opening is evaluated. A competing
boundary thickness remains an error.

An imported part reads the receiving opening's inputs, including inputs
used by a referenced vertex. Unselected parts supply no input requirements.
Notes and dimensions can read the same inputs even when their endpoints
depend on a projected part. The entry's version applies to all details,
including those declared or imported before the version line.

- A section profile spans the opening width. The plan cuts it at the
  plan height above the level, normally 1200 mm. A cut outside the
  opening omits the insertion from the general plan. The local drawing
  keeps its own cut at 1200 mm or, if outside, at mid-height.
- A plan profile spans the opening height. Its representative section
  cuts the opening at mid-width. The [building section](../form/section.md#detail-replacement)
  uses the crossing on the wall centre line, including on curved walls.
  If the crossing moves across a profile end or a change of depth with
  height, the building section retains the ordinary cut.
- Immediately after the profile, `extend 120..480` limits the span to
  local stations or heights in millimetres. Bounds accept length
  expressions and must increase. Cuts include the start and exclude the end.
  `extend local` keeps just the supplied view. Inline `plan part` and
  `section part` stay local, as do ceiling and joint details.
- The opposite cut uses each material interval separately. Curves use
  the insertion chords. A dimension or note can reference the generated
  rectangle vertices when the cut produces one interval. The first point
  is the lower left, followed by the lower right, upper right and upper left.
- The front shows the profile extent across the span. Identical generated
  fronts of the same material share one outline. There is no depth sorting.
  Explicit plan and section pairs retain their written views. An explicit
  elevation supplies the span before the opening defaults. An explicit
  range must agree with it.

## Parts and projections

In the following grammar each instruction or projection occupies one line. The [path grammar](paths.md) supplies `Chain`. A projection belongs to the preceding `part` until the next instruction. Indentation inside a detail only separates its instructions from top-level declarations.

```text
Part        = "part" Id Material Newline Projection { Newline Projection } [ Newline Extent ]
Projection  = View Chain
Extent      = "extend" ( "local" | Length ".." Length )
View        = "plan" | "section" | "elevation"
Point       = Name | Id ".p" Index | Length "," Length
Replacement = ( "plan" | "section" ) "replace" "wall" Vertex Vertex Vertex Vertex
            | "section" "replace" ( "floor" | "ceiling" ) Vertex Vertex
Vertex      = Name | Id ".p" Index
```

An optional `extend` ends the block. It applies only to an [opening profile](#opening-projections) with a plan or section.

Use one material and at most one projection per view. For a part confined to one view use `View part Id Material Chain`. Separate single-view instructions have distinct identifiers. Repeating an identifier in two independent instructions is an error.

```text
  let span 1200
  let face 9
  let t 6
  part Pane glass
    plan 0,face span,face span,face+t 0,face+t
    section face,700 face+t,700 face+t,2100 face,2100
  plan dim Width Pane.p1 Pane.p2 -90
  section note Glass Pane.p3 190,1900 "Pane"
```

Plan y and section x measure the same signed distance from the wall centre. Both transverse minima and both maxima must agree within the [length tolerance](../form/index.md). The check includes internal extrema of circular and cubic segments. Here both ranges are 9 to 15 mm. Moving the entire section projection by 20 mm fails even though its thickness is unchanged. Host-dependent coordinates are checked at each instance. This correspondence covers the transverse interval only. The two paths need not describe a reconstructible solid.

Within the current view, `Pane.p1` names the first point and subsequent indices count segment endpoints starting at 2. Controls, arc through-points and automatic closure do not add indices. Paths can use earlier vertices. Dimensions and notes use the evaluated points of their view. An unknown index or missing view is an error. A change to vertex order changes the index. Use a named point when its identity must survive reordering.

## Opening elevations

An `elevation` in a detail is the local front of a door or window. Its x
coordinate follows the plan station from left to right. Its y coordinate
is the section height above the host floor. In a shared part the width
interval must match plan x and the height interval must match section y,
including the extrema of arcs and cubics. The same point, path, dimension,
leader and material rules apply in each projection. Elevations do not cut
walls or add solids.

An opening can start with a front view alone. Reference four ordinates of
drawn elevation points in the binding. The alternative uses plan points
for the width and section points for the heights. Use this second form
for connections to walls and finishes. A host-dependent front needs a
placement to resolve its coordinates.

```muro-part
detail Front
  elevation point L 40,650
  elevation point R 1440,2200
  elevation line frame metal L R.x,L.y R L.x,R.y L
  bind opening width:R.x-L.x bottom:L.y top:R.y
asset W window detail:Front
```

The opening is 1400 mm wide and 1550 mm high. The local left station
is 40 mm. Use `section --detail Front --view elevation` to draw the front.

## Instructions

Write `detail Name` once at the top level. The name begins with a Unicode letter or underscore. It can continue with letters, combining marks, decimal digits and underscores. Names match after NFC normalisation. A Japanese name appears as written on the detail sheet and in the opening schedule.

Indent instructions one level. Within the detail, use ASCII letters, digits and underscores for local identifiers, starting with a letter or underscore. Lengths, points and marks share a local namespace. Declare every length or point before use. In the table, `view` stands for `plan`, `section` or `elevation`.

| Instruction | Meaning |
|---|---|
| `let id expression` | Name a length. Use decimals, length names and earlier point coordinates such as `H.y`, with signs, addition and subtraction. Do not put spaces inside an expression. |
| `view point id x,y` | Name a local point. In plan, x follows the opening width and y is transverse. In section, x is horizontal and y is height above the host floor. |
| `view part id material start next …` | Draw a closed path. The material token groups hatching. |
| `view line id material start next …` | Draw an open path. Each next item is a point for a straight segment or `arc via end` for a circular arc through a third point. The [shared path grammar](paths.md) also accepts `cubic control1 control2 end` and mixed segments. |
| `view dim id a b offset` | Measure the distance between points and offset the dimension along the left normal from a to b. |
| `view note id a b "text"` | Draw a leader from a to the label at b. Quote text containing spaces. UTF-8 note text stays literal in every [drawing language](../cli/index.md#drawing-language). |
| `bind opening width:R.x-L.x bottom:S.y top:H.y` | Use width from plan and heights from section, or supply all three from an elevation. |
| `bind ceiling height:C.y` | Set the ceiling underside to the section ordinate `C.y` above the level. |
| `match wall.faces A B` | Check two named plan vertices at one station against the negative and positive wall faces. |
| `plan replace A B C D` | Select the two transverse edges of plan parts at the start and end of the replacement. |
| `replace A B C D` | Identify two horizontal section edges, lower then upper, each from negative to positive wall face. |
| `group ceiling` | After the opening, start the final group of ceiling points, lengths, section marks and the ceiling binding. |

A path, dimension or note accepts a point name, a previously drawn vertex from its own view or a pair of expressions. Each `bind` takes its listed fields exactly once in any order. The width is a difference of two named x coordinates. The other fields each require a named y coordinate. Each of those names must appear directly on a path in its view. A dimension or note alone does not qualify. An opening or ceiling detail accepts each binding once. A [standalone part](#standalone-parts) has no binding. An arc requires distinct non-collinear points. Zero-length straight segments, nonpositive widths, heights and ceiling heights are errors.

## Instances and output

Declare or import the definition before a `window detail:A` or `door detail:A` instance. An [opening asset](asset.md#local-details-on-a-type-or-placement) can supply the detail or accompany an instance detail. In muro 2.0.0 omit `w`, `h` and `sill` on a bound placement. In muro 2.1.0 these fields can supply [opening inputs](#opening-projections). A door requires a zero bottom. The opening retains its type, position and operation. Set `scope` and `insert` on the placement. Several instances may refer to one detail. To change the binding, scope or insertion in an override, remove and add the opening. A `space` resolves its `detail` after composition and cannot combine it with `h` or `ceiling:0`.

## Dimensions at each opening

The opening still takes its width, sill and head from the point ordinates. In 2.0.0 those values must be independent of the host. In 2.1.0 they can use the opening inputs below. In other expressions, `host.t` is the actual wall thickness including its default, and `host.half` is half that value. The centre line is at plan y and section x equal to zero. With `match wall.faces A B`, the two plan vertices must have equal x and y coordinates of minus and plus half the thickness respectively. Use these same vertices on the dimension line. A two-view part also checks its own transverse interval.

```muro
muro 2.1.0
grid X 0 4200
grid Y 0 3600
level L1 0 h:2800 slab:150
space /L1/a room X1..X2 Y1..Y2 h:2600
space /out outside:1
detail Bay
  plan point L 0,0
  plan point R 1500,0
  plan line Pane glass L R
  plan point P -80,-host.half
  plan point Q -80,host.half
  match wall.faces P Q
  plan line Face base P Q
  plan dim Thickness P Q 40
  section point S 0,740
  section point H 0,2100
  section line Edge glass S H
  bind opening width:R.x-L.x bottom:S.y top:H.y
  section point A -host.half,S.y-130
  section point B host.half,A.y
  section point C -host.half,H.y+90
  section point D host.half,C.y
  section part Lower base A B B.x,S.y S A.x,S.y
  section part Upper base C D D.x,H.y H C.x,H.y
  replace A B C D
  group ceiling
  section point T host.half,host.ceiling
  section line Finish board T T.x+250,T.y
boundary /L1/a /out edge:E t:200
boundary /L1/a /out edge:W t:200
boundary /L1/a /out edge:S t:300
  window detail:Bay name:One scope:both insert:left
boundary /L1/a /out edge:N t:220
  window detail:Bay name:Two scope:opening
```

`scope:both` checks the detail ceiling against the finished underside of the boundary room (the first side with a region, starting with side a). It is the default when a detail declares both bindings. A missing or inconsistent ceiling fails the check. To read the room height, use `host.ceiling` in the final group and omit `bind ceiling`. A host-dependent ceiling cannot drive a space. A binding independent of the host can supply the underside through `space ... detail:Name`. The 30 mm ceiling board extends above that ordinate. An ordinary `h` continues to set the top of the board. For example, `h:2630` supplies `host.ceiling` of 2600. A varying ceiling profile cannot supply a constant host height.

`scope:opening` is the default for an opening without a ceiling binding. On a mixed detail it requires `group ceiling` and omits everything from that row onward at this opening. Keep the opening paths and shared points before the group and declare the ceiling point inside it. koyu does not infer a group from a material, label or coordinate.

## Local replacement in a plan

For both a plan and a building section, at least one projected part must
occupy area between the selected seams. A line or a part touching only
the seam cannot replace the opening. The detail may leave cavities.
The strip must contain every piece of the opening cut in plan.

Use `plan replace wall A B C D` with four plan vertices. This removes the host strip and draws the full part and line paths, including material beyond the wall faces. The short instruction `plan replace A B C D` clips those paths to the strip. A to B and C to D must each be a straight edge of a closed part, from `-host.half` to `host.half` at a single x. Their x positions must enclose the bound width. The first point of the width expression's subtracted pair (L in `R.x-L.x`) locates the starting jamb.

On an opening with `insert:left` or `insert:right`, positive plan y points to that side of the directed run. Plan x follows distance along the wall. The cut height fixes the position of an inclined wall. The [plan replacement](../form/plan.md#detail-replacement) and section replacement are independent. The same `insert` activates whichever seam pairs the detail supplies.

## Local replacement in a building section

Use `section replace wall A B C D` to remove the host cut and draw the full section paths. The short instruction `replace A B C D` clips the paths to the wall. The four vertices must form two straight edges on closed section parts outside the ceiling group. Each edge spans the wall at a single height. Both section opening anchors must lie within the wall thickness. The lower and upper heights must enclose the opening and lie within the wall. Face and ceiling comparisons use the [length tolerance](../form/index.md). The room datum is the floor of the hosting level.

A final `group ceiling` can extend a targeted wall replacement. Start the second `section replace wall` at the previous upper edge and end it at a higher edge. Each must span both faces. An instance with `scope:opening` keeps the first interval.

A targeted wall replacement can also select one floor span before the group and one ceiling span inside the group. Each span requires two distinct vertices of drawn parts. Both vertices must lie on the same finished face. The floor datum is zero and the ceiling datum is the bound or host underside.

```text
  section replace wall Lower.p1 Lower.p2 Upper.p4 Upper.p3
  section replace floor Threshold.p1 Threshold.p2
  group ceiling
  section point C 100,host.ceiling
  section part Board finish C 680,C.y 680,C.y+30 100,C.y+30
  section replace ceiling Board.p1 Board.p2
```

These selections remove matching host slab cuts over the specified span. The section checks the full span of the host finish and requires material
inside the selected slab cut. It allows gaps between parts. Other rooms, levels and projections remain in place. See the [section contract](../form/section.md#detail-replacement).

Set `insert:left` or `insert:right` on the opening to point positive section x toward the left or right of the directed boundary segment from its first endpoint to its second. Without this selection the general section keeps its body cut. See [section geometry](../form/section.md#detail-replacement) for the clipping and projection rules.

The [sheet selection](../cli/index.md#opening-details) can limit these
insertions by door or window type. The placement and its bound dimensions
remain effective on every sheet.

[OPN11](../diagnostics/opn.md#opn11) checks the opening height. [OPN12](../diagnostics/opn.md#opn12) checks dimensions and scope at the opening. [HGT06](../diagnostics/hgt.md#hgt06) checks the ceiling host. The regular opening placement and storey-height checks also apply.

[Section output](../cli/section.md) with `--detail Bay --for One` draws the resolved views. Local paths add no solids. A plan cut only intersects openings at its cut height. Wall paths, floor steps and roof surfaces come from the building declarations. No rule infers fit between profiles or correspondence between unbound marks. The IFC exporter does not preserve these local drawings.

## Host coordinates

In muro 2.1.0 an unindented `attach` places a standalone part or a joint.
Use `on` for the element that receives the detail and supplies its
dimensions. Choose `at` according to which change should move the detail.
A beam can use any of the three forms.

| Basis | Example on the same beam | Effect of moving the beam start along its axis |
|---|---|---|
| Element | `attach clip Clip on:/girder at:800,50,20` | The clip stays 800 mm from the start. |
| Grid | `attach clip Clip on:/girder at:X2,Y2` | The clip stays at the intersection of X2 and Y2. |
| Contact | `attach clip Clip on:/girder at:L1/X2/Y2` | The clip stays at the column centre while the beam reaches it. |

The [boundary](#wall-connections) and [stair](#stair-connections)
forms keep their own stations.

```text
attach label Detail on:reference at:location [face:kind] [area:name]
       [edge:N|E|S|W] [offset:along,left] [angle:degrees | to:point]
       [count:N] [span:mm] [scope:plan|section|both|local]

location = x,y,z | path,fraction,level | fraction,level
         | grid,grid[,level] | reference
point    = x,y | grid,grid
```

Write the options on one line. A label is unique among top-level
placements. Use `drop attach label` before replacing one.
Local y points left of local x in plan. Local z points up, including
on a ceiling. The receiving height is sampled at each station. On a
slope, x and y are horizontal distances. The profile stays vertical.

| Host | Origin in plan and positive x direction | Zero height |
|---|---|---|
| Beam or strip foundation | Start of the centre line, towards its end | Underside |
| Column or pad | Centre, along its width axis | Base |
| Mat | First outline point, towards the second | Base |
| Room, including a ramp | Lower corner of the combined range bounds in the room’s grid frame, along the lower edge. For ranges in different frames, use a grid position or a named area. A cell uses its first canonical edge. | Finished top at the station, or underside for a ceiling |
| Named area | Start of its first perimeter edge, along that edge | Same as the selected room surface |
| Roof | First edge of the outline, otherwise the first surface row or face in plan | Roof top |
| Component without a selected face | Component centre, along its rotated width axis | Level |

A cell starts at the first reference in canonical order and runs
counterclockwise. An inferred roof without an outline, surface or face
has no authored axis. A missing or ambiguous host is an error.
A component's own placement stays independent. Only an explicit
attachment to its area follows the component.

For example, `attach clip Clip on:/girder at:800,50,20` places the
origin 800 mm along the beam, 50 mm to the left and 20 mm above
its underside. `angle` turns the detail counterclockwise from the
host axis at that origin. Section x points left of the resulting
axis. Section y is height from the origin. Elevation x follows the axis.
Height readings such as `host.memberBase` and `match` use the origin as
zero. A `bind` decision still sets a dimension relative to the level.

### Grid positions

A grid pair `at:X2,Y2` uses the receiving height in the table above.
It requires `on`. A triple `at:X2,Y2,L1` uses the written level with
any offset and can stand alone. With either spelling the initial axis
is world +X, including on a rotated grid. A grid segment takes its
direction from the endpoints. A grid station that misses its host fails.

### Contacts between elements

With `at:reference`, name a second, distinct element by its Form
reference. The first element supplies the receiving height and any
replacement target. A second room contributes its floor or platform,
or its ceiling when selecting a ceiling. Component footprints alone
supply no contact height.

- A column or pad selects its centre. Two centres must coincide.
  With a beam or strip the centre must lie on its axis. Two such axes
  must cross once within both members. Use the first element's direction.
- Otherwise use the midpoint of the shared straight edge in plan.
  Collinear adjoining pieces form one edge. Use `edge:W` to select the
  west side of the **second** element, including along a hole in the
  first. The tangent keeps the second element on the left. For diagonal
  edges the larger normal component selects the side, with Y winning a tie.
  The selection must give exactly one edge. Either room may span several
  grid frames because the common edge supplies the origin and direction.
  Omit `edge` for point contacts.
- A contact requires both footprints and touching or overlapping height
  intervals at the selected station. An offset along a shared edge
  moves this check along the edge and must stay within its ends.
  For a point contact the check stays at the centre or crossing.
  The final origin must still meet the first element. A contact takes
  neither `to` nor `count`.

For a contact or a path station, `offset:along,left` shifts the origin
in millimetres along the initial direction and to its left **before**
`angle` turns the detail. For example, `on:/girder at:L1/X2/Y2
offset:800,0 angle:270` measures 800 mm from the column along the
girder, then turns the detail clockwise by a quarter turn.
A zero offset is equivalent to omitting it.

### Segments, paths and host selection

- A single station uses `at` as its origin. The section span is centred
  there and defaults to 1 mm. It selects cuts, without stretching the paths.
- With `to`, use the same coordinates as `at` for the second point,
  without z. The endpoints define the axis, the origin is the midpoint
  and the length supplies the span. Omit `angle` and `span`.
- With `to` and `count` (2 through 10000), the first and last origins are
  the endpoints. Intermediate origins divide the interval equally. Each
  uses its own `span` and samples its own host.
- To follow a [path](paths.md), write `at:/path,0.5,L1` for the
  half-length station. Use `at:0.5,L1` with `on` and `area` for the
  perimeter of a named region. The fraction ranges from 0 to 1.
  Height uses the written level and any level offset. Local x follows the tangent. `angle:90` turns it to the left normal.
  A count on an open path includes the starting station and the end.
  A closed path or perimeter divides one circuit without duplicating
  its start. This places rigid details at stations. It does not bend
  the paths of a part between stations.
- Without `on`, use local dimensions only. With `on`, use the room path
  or the body's Form reference. A room selects a
  floor or platform. Use `face` to select a body kind explicitly, including
  `floor`, `platform`, `ceiling` or `ramp`. A room's `area` restricts
  the station to the named region. A component area without `face`
  supplies only the footprint dimensions.
- Each origin must meet the selected surface. Different heights at the
  same point require a more specific selection. A joint reads
  `host.memberWidth` and `host.memberDepth` from the projected extents,
  `host.memberBase` and `host.memberTop` at the origin, and the applicable
  floor, ceiling or roof heights. Use `match` to check a dimension. At an unshifted level a room
  can supply a `bind floor`, `bind ceiling` or `bind slab` decision.
  A roof accepts `bind roof` and `bind roofT` under the same rules as
  a wall attachment. Competing decisions are errors. A binding applies
  once to the named owner, including for a repeated placement. Use `replace member` or the corresponding surface target
  for an actual cut. An absent host or a replacement missing its target
  is an error. A part overlapping remaining cut material produces a review
  warning on the section sheet. This check only compares the selected cut.

```muro
muro 2.1.0
grid X 0 4000
grid Y 0 3000
level L1 0 h:2700 slab:200
space /L1/r X1..X2 Y1..Y2
  area X1..X2 Y1..Y2 name:strip
detail Trim joint
  let z host.floor
  section part trim metal -10,z 10,z 10,z+4 -10,z+4
attach row Trim on:/L1/r face:floor area:strip at:400,800,0 to:3600,800 count:3 span:80 scope:section
attach side Trim on:/L1/r at:600,1800,0 angle:90
```

The row places three strips at x = 400, 2000 and 3600 mm. Their tops
are 4 mm above the floor. The second placement turns the axis 90 degrees.
The Form references are `#row.1`, `#row.2`, `#row.3` and `#side`.
Use a quoted reference such as `for:"#row.2"` in a drawing.

## Stair connections

A [stair space](vertical-circulation.md#optional-stair-construction)
accepts repeated `attach` rows. Each uses a `detail Name joint`
definition without a `bind`. The label is unique on the stair.

```text
attach label Name at:site [on:part] [side:left|right] [scope:plan|section|both|local]
```

| Site | Placement |
|---|---|
| `step` | Every tread nosing at its upper surface. The arrival floor has no extra tread. |
| `start`, `end` | Lower or upper floor line of each flight. |
| `landing` | The incoming edge of each intermediate landing. |
| `post`, `rail` | Each flight post at its base or at the top of its handrail. Requires `rail` and a side. |
| `side` | The first nosing on the selected curb or wall. Requires a side. |

Only the last three sites take `side`. Left and right face uphill.
Omit `on` to repeat on every matching part. Directional stairs name
flights `F1` and `F2` and the intermediate landing `L1`. A named route
uses its written names. The first tread of each flight is 1. A landing
uses the last riser number of its incoming flight.

Use `host.width`, `host.tread`, `host.riser`, `host.step`, `host.rise`
(total), `host.floor` (placement elevation) and `host.slab` (departure
level). On a variable flight, `host.width` measures the distance between
the two edges at the placement station. `host.rail`, `host.waist`, `host.curb` and `host.wall` require the corresponding written dimensions. The local section runs uphill with positive height upwards.
The plan uses the same origin. A connection may supply a plan, a section
or both. With no scope the stair inserts the projections supplied by the
detail. Only the stair body in a section can be replaced.

```muro-part
detail Finish joint
  let going host.tread
  section part Layer stone 0,-40 going,-40 going,0 0,0
  section replace stair 0,-40 going,0
space /L1/stair stair X1..X2 Y1..Y3 stair:N form:return
  attach finish Finish at:step
```

`for:"/L1/stair#finish.F1.3"` selects the third placement of `Finish`
on the first flight for a [drawing](../drawing.md#stair-views).
The section window changes the cut. Small connection parts remain
drawing geometry.

## Wall connections

```text
Joint      = "detail" Id "joint" Newline { Instruction Newline }
Instruction = ProjectionRow | Let | "use" Id EarlierDetail (PartId | LetId)
            | ("bind" | "match") Dimension Expression
            | ("plan" | "section") "replace" Target Point Point
Placement   = "attach" Label Id { Option }
Option      = "at:" Fraction | "span:" Length | "room:" Path
            | "area:" Name | "edge:" Edge | "corner:" Edge
            | "roof:" Path | "member:" Reference
            | "scope:" ("plan" | "section" | "both" | "local")
```

A projection row can define the same points, parts, paths, dimensions and
notes as an opening detail. Place the attachment under one material wall.
Choose a segment with `edge` if necessary. The default room is the first
space on the boundary. Select the other with `room`. Measure `at` along
the directed wall at its storey datum, from 0 to 1 (default 0.5).
The [section](../form/section.md#connections-at-a-wall-station) selects
a crossing on this axis within `span` mm centred there (default 1).
The span includes both ends. Scope
selects projections (default both). In plan x advances along the wall
and y points into the room. In section x points into the room and y
measures height from the level. Both systems start on the wall axis.

```muro
muro 2.1.0
grid X 0 4800
grid Y 0 3600
level L1 100 h:3000 slab:200
detail Base joint
  bind t 180
  bind floor -120
  match slab 200
  section part Pan stone host.half,host.floor 480,host.floor 480,host.floorBase host.half,host.floorBase
  section replace floor Pan.p1 Pan.p3
  section note Level Pan.p1 650,80 "FL {host.floor}"
space /L1/r room X1..X2 Y1..Y2
  area X1..X2 Y1..Y1+800 name:strip
space /out outside:1
boundary /L1/r /out edge:S
  attach base Base at:0.5 span:600 area:strip
boundary /L1/r /out edge:N
boundary /L1/r /out edge:W
boundary /L1/r /out edge:E
```

Each `bind` owns a single dimension. A second assignment, even of the
same value, fails. Use `match` to require equality. Only a comparison or
a drawing expression can read a resolved `host.` value. The strip in the
example has floor -120 and soffit -320 relative to L1. The note becomes
`FL -120`. Braces in a note evaluate a length expression. Literal text
stays literal. A named area must contain the interior side of the station.

Without `area`, `bind floor` sets the finish over the entire fitted room.
The floor follows curved edges, including the strips at opening jambs.
A room floor profile or any local `floor-z` assignment conflicts with
this decision. A lowered floor keeps its slab thickness and participates
in the clearance check against the ceiling below. The source model
retains the attachment and its definition without adding area declarations.

Wall, floor and ceiling readings follow the station as the wall moves
with height. The floor and ceiling probe starts 1 mm inside the room.
At an endpoint the probe also moves 1 mm along the wall toward its
interior. The wall bottom reads the specified or default lower limit
even at a doorway. Roof and member selection use the datum position.

## Shared fields and projections

An `attach` row selects projections independently of the location.
`scope:plan` and `scope:section` require the named projection. `scope:both`
selects all supplied projections. `scope:local` keeps the resolved detail
available for an individual view without inserting it into general views.
A local attachment cannot bind a dimension or remove material.
The `scope` on a door or window instead controls its ceiling binding.

The following table lists the fields available to `host.` and `match`,
the subset that `bind` can set and the projections in which a rectangle
can replace material. Each reading requires the corresponding host.

| Target | Read | Bind | Replace |
|---|---|---|---|
| `wall` | `t` `half` `bottom` `top` | `t` `bottom` `top` | `plan` `section` |
| `floor` | `floor` `slab` `floorBase` | `floor` `slab` | `section` |
| `ceiling` | `ceiling` `ceilingTop` | `ceiling` | `section` |
| `roof` | `roof` `roofBase` `roofT` `eave` | `roof` `roofT` | `section` |
| `return` | `returnT` | — | `plan` `section` |
| `member` | `memberWidth` `memberDepth` `memberTop` `memberBase` | — | `plan` `section` |
| `stair` | `tread` `riser` `width` `waist` `rail` `step` `rise` `curb` `wall` `floor` `slab` | — | `section` |

On a wall, `half` is half the wall thickness. `floor` and `ceiling` are
the finish and underside of the selected room or area. `floorBase` and
`ceilingTop` read the opposite faces. If an inclined wall meets the
floor finish but its extension misses the underside, `floorBase` reads
the underside vertically below that contact on the same slab. This
requires a floor at the station and material below the contact.
`slab` sets the level slab thickness.
`roof` sets the top of an explicit flat roof. `roofT` is its thickness and
`eave` is the signed transverse extent. `returnT` reads the thickness of a
wall meeting the selected corner. Member width and depth run along and
across the wall. Member heights are relative to the storey datum.

A replacement selects opposite corners of a local rectangle in the
named projection. Both views accept `wall`, `return` and `member`.
Sections also accept `floor`, `ceiling` and `roof`. See
[section cuts](../form/section.md#connections-at-a-wall-station).
Each rectangle needs material in the portion removed from its target.
A joint can also draw paths without removing material.

## Reusing parts and lengths

`use Local Earlier Length` imports the finite value of an earlier `let`
under a local name. The expression must resolve without a host. Select
a declared length explicitly. Other parts, matches and bindings stay in
the defining detail. The same value can drive different parts on a wall
and on a stair.

```muro-part
detail Base joint
  let thickness 20
  section part Trim stone 0,0 thickness,0 thickness,90 0,90
detail Tread joint
  use finish Base thickness
  section part Facing stone 0,-finish host.tread,-finish host.tread,0 0,0
```

`use Local Earlier Part` resolves the named part from an earlier definition
on this host. It imports its projections, material and vertex references
as `Local`. A host-dependent arc keeps its endpoint number. The receiving
placement supplies only the dimensions used by the selected projections,
including referenced lengths, point coordinates and vertices in earlier
parts. For example, reading `Guide.p2` on a stair works when only
`Guide.p1` uses the wall thickness. Reading `host.t` on that stair fails.
All instructions are checked when declared. The defining detail keeps
its own notes, replacements, bindings and matches.
See [material conflicts in a cut](../form/section.md#connections-at-a-wall-station).

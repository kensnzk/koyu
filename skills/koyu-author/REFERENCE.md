# muro — the notation, the working subset

Use `muro 2.0.0` with `mode spatial` for allocation before boundary decisions. Declare the mode once in the entry; imports cannot change it. Unwritten faces stay unresolved, and `h:` / `slab:` may be omitted. `check` still verifies structural consistency. Architectural assessment is unevaluated until the mode is removed; removing it restores default walls.

muro describes architecture with SPACE as the primary element. A wall is not a
thing you draw: it is the boundary relation between two spaces, and it is
DERIVED. Two spaces that touch with nothing declared between them means "wall",
not "undefined". Form is generated, never authored. Write the spatial
configuration; let koyu produce the geometry.

## The line model

One line, one statement: `keyword positional-args… key:value…`. Tokens are
whitespace-separated. No brackets, no terminators, no line continuation.
`#` starts a comment. Blank lines are ignored. All lengths are millimetres.

Indentation is one level deep and attaches a line to the one above it:
A `boundary` takes `door`, `window`, `seg`, `line`, `attach` and height
limits. A `space` can have `area`, `floor` and `ceiling` children.
Declare grids, levels, assets, named paths and details before using them.
Boundaries may name spaces declared later.

## The version line

```muro
muro 2.1.0
```

Optional. If you write it, it goes in the ENTRY layer only, exactly once — never
in an imported layer. Accepted versions: 0.1 0.2 0.3 0.4 0.5 1.0 1.1 1.2 1.3 1.4 1.5 1.6 1.7 1.8 1.9 2.0 2.0.0 2.1.0.
Write `muro 2.1.0`. The word belongs to the version: `muro` from 1.2, `koyu` at 1.1
and earlier. A file with no version line is read as 1.1 and stays there.

## grid — the reference lines

```muro
grid X 0 6400 12800 19200
grid Y 0 5600 7600 13200
```

Give each station a unique literal name (`grid Y 0:Y3 1800:Y3′ 6300:Y4`) or omit all names in that family. With automatic names, X coordinates become X1 X2 X3… west to
east, Y coordinates become Y1 Y2… south to north. Indices start at 1; there is
no X0.

- Two or more coordinates per axis. One is an error.
- Strictly ascending. Equal values are an error. Negatives are fine.
- Once per axis across ALL layers. Re-declaring `grid X` anywhere is an error.
- A grid reference is `X2`, or `X2+600` / `Y3-150` — one signed INTEGER offset,
  no spaces, no decimals. `X2 + 600` and `X2+600.5` are both errors.

Use `frame AB at:X2,Y2 angle:30 A:0,3000 B:0,4000` to add an independent
orthogonal grid. The specified angle turns the local +A direction counterclockwise
from world +X; local +B lies 90° to its left. `A2,B2` is a local intersection.
`A1+500,B2-200` applies offsets in that same basis. For room ranges write
`space /L1/wing A1..A2 B1..B2`.

In muro 1.8, `grid Y 0 4000 slope:1/5` inclines all Y lines, with the
listed northings measured at X1. An additional straight reference line can
be defined by two distinct X,Y grid points, e.g. `axis D1 X1,Y1 X3,Y2+300`. In a point
reference, `X2,D1`, `D1,Y2` and `D1,E1` denote unique intersections with
previously declared lines. Primary grid references can still carry a signed
offset. A space can use `cell:X1,D1;X2,D1;X2,Y3;X1,Y3` to allocate a
simple perimeter in corner order. It may turn inward or cross grid frames.
Under the space, each `hole X1,Y1 …` traces an interior exclusion using
the same point references.

## level — the storeys

```muro
level L1 0 h:3600 slab:600
level B1 -4200 h:3600 slab:600 underground:1
level L4..L10 11000 pitch:3000 h:2500 slab:450
level R 30200 slab:500
```

`level <name> <z-mm> [h:] [slab:] [pitch:] [underground:]`. `z` is the floor
level, and may be negative. `h` is the default ceiling height for spaces on the
level; without it (and without `h` on the space) a space with a region is a
SUF01 error. `slab` is the floor build-up above; omitting it is a SUF03 warning
and generates no floor. `underground` is declared, never inferred from a
negative z.

A range name (`L4..L10`) requires `pitch:` (the storey height) and forbids it
on single levels. Two levels at the same z is an LVL01 error. A level with no
spaces is legal and idiomatic for a roof.

## space — the primary element

```muro-part
space /L1/entry room X1..X2 Y1..Y2 name:Entrance
space /L1/hall hall X2..X4 Y1..Y2 name:"Entrance hall" daylight:1
space /L1/big ldk X1..X3 Y1..Y2 + X1..X2 Y2..Y3 name:L-shaped
space /out name:Outside outside:1
```

`space <path> <type> [region] [attrs]`.

- The PATH is identity. `/L1/entry` — the first segment binds the space to the
  declared level `L1`. Segments are single tokens: use [a-z0-9-] (Japanese is
  also fine). Never put `..` or `:` or whitespace in a segment.
- The TYPE is the room's PURPOSE. It is OPTIONAL and the vocabulary is OPEN:
  room, ldk, corridor, hall, stair, ev, shaft, wc, office, unit, balcony,
  garden, parking, ramp — any word, or none. **`check` reads no type word at
  all**; some `validate` rules do, so the purpose written here decides which of
  them apply. Facts of composition are attributes instead — `outside:1`
  (outside the building; may be split, e.g. /out/road) and `void:1` (an atrium:
  no floor, no area, impassable). Misspell one of those and it is an error
  (ATT03), which is the point of putting them there.
- The REGION is exactly two range tokens, one X and one Y, in either order.
  Offsets are allowed (`X1-1500..X3+1500`). Unions for L-shapes use `+` as a
  standalone token between rectangle pairs. Ranges may be written descending but
  emit them ascending. A region is optional (an `outside:1` space needs none).
- Never nest two spaces with regions — overlapping regions are a GEO02 error.
  To subdivide, make the parent a `zone` (which has no geometry).
- Attributes: `name:` `h:` `daylight:`(0/1) `ceiling:`(0/1) `level:` `uid:`
  `floor:` `spec:` `stair:`(N/E/S/W) `lift:`(1) and a few more. Any key outside
  the ledger is an ATT03 error unless it is namespaced (`acme.note:x`).
- A NAMESPACED key is how every division of the building other than purpose is
  written — a tenancy `lease.category:common`, a fire compartment
  `fire.compartment:A`, a department `dept.name:sales`. `check` carries them
  without reading them (the tenancy rules of `validate` read `lease.category`),
  a space may carry as many as it likes, and a `zone` passes its own down to
  everything beneath. `koyu stats --by lease.category` totals the areas by one.
  There is no privileged key and no default: nothing is grouped unless you name
  the key.

Minimum useful file — four lines, one room, and it checks green:

```muro
grid X 0 3600
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2
space /out outside:1
boundary /L1/a /out
```

Add one more space and a wall appears between them. You did not draw it.

## Local elevations

In muro 2.0.0 use a named area for a local `floor-z` or `ceiling-z`.
A signed offset refers to the named level. A lower floor keeps its slab
thickness. Check its clearance over the ceiling below. An outdoor area
accepts a floor without a ceiling. Use quoted grid and level pairs on
`floor-z` for a bounded ramp or `ceiling-z` for a sloping drop.
A `floor` or `ceiling` child spans the whole room. For a plane, supply
three non-collinear grid intersections with elevations, for example
`floor X1,Y1,L1 X2,Y1,L1+300 X1,Y2,L1+80`. Check the elevation at
the fourth corner too.

Use one family per profile, X, Y or either direction of a rotated
frame. Order stations from the minimum to the maximum coordinate of
the written range, union or cell. Keep area footprints out of holes.
For a wing on AB, `floor A1,L1 A2,L1+300 A3,L1` peaks at A2.
A section along A2 shows that height even when a wall is inclined.
Parallel named axes can set the stations instead. Place the first
and last axes at the limits of the footprint and list the intervening
axes in order. Heights vary perpendicular to the axes. Keep grid
families and named axes in separate profiles. A local area accepts
a range pair, `cell:` with semicolon-separated grid corners or
`path:` with the address of a previously declared path. A path can
combine straight edges, arcs and cubics. The area closes the final edge.
For a fitted storey, give each roof positive thickness and complete
geometry. Use `cover:partial` to leave exposed regions to the inferred
roof. A `hole` cuts the roof and following lining. Check overlapping
roofs for vertical clearance. Use `trim S /path -400` for a south
edge or N, W or E for the corresponding side. A wall with a named
roof top must fit that roof alone. Link an upper void to each lower room it crosses with
`type:void`. Their allocations can differ. Keep curved extensions
within the union of the linked lower rooms. A setback leaves an
inferred roof over the exposed portion of the lower room. Check a section through the projecting
slab and the void.

Use `stack` or `boundary type:stair` to connect the upper room of a
stair, ramp or escalator. The flight cuts the receiving floor. A local
`floor-z` in the departure or receiving space can set the height of
either end. Keep the finish level across the full edge at each end.

### Optional stair rows

A direction gives a complete basic stair. For a named route use
`stair:path` with alternating `flight` and `landing` rows, ending
in a flight. Reference a centre line, width and riser count on each
flight and a closed path on each landing. Use a stair boundary to
select the arrival room. For a varying width, write `width:1=1000,7=1200,13=950`
on a flight of 13 risers. A path that returns above itself needs a single
flight, `clearance` on the construction row and an arrival slab.
Both forms accept `construction` and
`attach` rows. Use `runs` to inspect dimensions and `details` to
look up the resolved placement references.

## Local drawings

In muro 2.0.0 a later, stronger `over asset` updates existing door and
window references. Write a value on the opening to keep it independent
of future type changes.

In muro 2.0.0 a `detail` can supply an opening’s width and elevations or a space’s ceiling height. Declare it before its instances. Set `detail:Name` on a door or window type or on its placement. Keep the type reference when adding a local detail. In muro 2.0 and 2.0.0 match any type dimensions and omit `w`, `h` and `sill` on the placement. In muro 2.1.0 the placement can supply these inputs before the type. The binding sets the final dimensions. Set `scope` and `insert` there only. A space with a ceiling binding omits `h`. Write `section point S 0,600` for a sill and refer to `S.y` in `bind opening`. Read `host.half` for opposite wall faces. Use `scope:opening` to exclude the final `group ceiling` or `scope:both` to check its height. Declare a shared part with `part Id Material` and consecutive `plan` and `section` paths. Match plan y and section x extents. Add an `elevation` projection for the front, matching plan x and section y. A front alone can bind width, bottom and top from elevation points. Use `Id.p1` for the first vertex in that view. Use `plan replace wall` for two transverse edges and `section replace wall` for two horizontal edges. Use `section replace floor` or `section replace ceiling` with two finish vertices for the host slab. A bound ceiling is its underside. Activate the selected views with `insert:left` or `insert:right`. Use `section --detail Name --for OpeningName` for the instance and `section --at` for the building cut.

### Curves and joints

`path /run X1,Y1 cubic 1200,-700 4200,-500 X3,Y1` runs between
grid points. Local X measures along the chord and positive Y to
its left. `arc` takes a through point and an end. A new grid endpoint
starts the next chord. Apply `line /run` to the matching boundary.
For an inclined wall write successive `line` children with ascending
`z:` levels. A translated upper chord retains the base shape.
A changing section can supply its own chain. A wall following a
named roof has to fit below it. A returning surface needs nonzero
projected triangles and an unambiguous vertical order.

For a connection without an opening, write `detail Base joint`
and `attach foot Base at:0.5 span:900` on the chosen wall.
A `bind` supplies a dimension, `match t 100` checks thickness,
and `host.half` reads it divided by two. The view and `replace`
limit the insert. Share an earlier part with `use Alias Earlier Part`.
For each replacement, place a closed part inside the removed region
or crossing into it. Touching its edge alone fails. Keep the complete
opening cut inside the plan seams. Check the entry and the actual cuts
that use these attachments.

## band — a strip divided by width

```muro-part
band X X1..X2 Y1..Y2
  space /L1/entry hall w:1500 name:Entrance
  space /L1/wc    wc   w:900  name:WC
  space /L1/wash  wash w:1500 name:Washroom
  space /L1/bath  bath w:rest name:Bathroom
```

`band <X|Y> <Xrange> <Yrange>` plus indented `space` members. The axis letter is
the direction the members run along; the two ranges are the strip. Each member
carries `w:<positive integer mm>` and at most one carries `w:rest`. The widths
must sum exactly to the strip width, or it is a parse error.

- Band ranges must be written ascending — unlike a space region, a reversed range
  is rejected.
- No `key:value` on the band line itself, no `+` unions, no `level:` or
  `area` on members.
- Bands vanish at parse time: they expand into ordinary spaces, and the derived
  cut positions are spelled against the nearest grid line below.
- **One-dimensional.** A member touches its two neighbours in the strip, and
  whatever lies across the strip's long edge. Circulation in the middle of a band
  serves only the two rooms beside it.

Prefer bands to hand-computed regions. `w:1500` and `w:rest` are decisions;
`X2+1600` is arithmetic.

## boundary — the relation, and the only way through

```muro-part
boundary /L1/entry /L1/hall t:120 spec:PW1
  door w:900 h:2000
boundary /L1/hall /L1/corridor type:open
boundary /L1/hall /out t:180 spec:EW1 fire:60
  door w:1800 edge:S name:Entrance
  window w:2400 edge:W sill:800
boundary /L1/stair /L2/stair type:stair
boundary /L1/void /L2/void type:void
```

`boundary /pathA /pathB [attrs]` + indented openings. The wall segment is
derived from where the two spaces touch; you never give it coordinates.

- `type:` is one of wall (the default) / open / stair / shaft / void. `stair`,
  `shaft` and `void` join spaces on ADJACENT LEVELS whose plans overlap.
- **You do not write walls.** Every touching pair with no declared boundary
  becomes a wall automatically. Write a boundary line only to make it `open`, to
  hang a door or window, to set thickness (`t:`) or spec, or to make it a railing
  (`air:1`).
- **A derived wall has no door, so it cannot be walked through.** If a room must
  be reachable, declare the boundary and give it a door.
- Other attributes: `t:`(mm) `air:1`(railing) `edge:`(N/E/S/W, seen from the
  first path) `h:` `spec:` `fire:` `sound:`.
- Errors to avoid: the same pair declared twice (BND02), a boundary between
  spaces that do not touch (BND04), a boundary naming a space that does not
  exist (REF01).

## Openings

`door` and `window`, indented under a boundary. `w:` is required (in mm, or
supplied by an asset). A door without `h:` reaches 2000. Position with
`at:0.4` (a ratio along the segment, default 0.5) or `from-start:150` / `from-end:150` (mm to the nearer jamb). The same applies to `seg`. Use `edge:N|E|S|W` when the boundary has
more than one segment — against an `outside:1` space it is effectively required,
and omitting it is an OPN05 error.

```muro-part
asset SD1 door w:800 h:2000 style:sliding name:Sliding
asset W1 window w:2600 h:2200 sill:0

boundary /home/ldk /home/hall t:120
  door SD1 edge:E
```

The first bare token after `door` is an ASSET NAME, not a label — labels go in
`name:`. Declare the asset before it is referenced.

## zone — aggregation without geometry

```muro
zone /home name:Dwelling lease.category:exclusive
zone /site name:Site site:1 area:126.24
```

A zone gathers every space whose path starts with its own. It has no region and
cannot appear in a boundary. Keys: `name:` `site:`(0/1, one per model)
`area:`(declared site area in m²) `uid:`, plus any namespaced key, which every
space beneath inherits: the space's own declaration wins, otherwise the deepest
zone above it supplies the value.

## import — composition, one file per concern

```muro-part
# main.muro — the entry
muro 2.1.0
name Corner building
unit mm
grid X 0 6400 12800
grid Y 0 5600 11200
level L1 0 h:3600 slab:600
level L2 3600 h:2900 slab:450

import ./assets.muro
import ./L1.muro
import ./L2.muro
```

`import <relative-path>` with the extension written out. One file is one layer.
Put the version line, the grid and the levels in the entry; put spaces and
boundaries in per-level layers. Rejected as conflicts, with both sources cited:
duplicate space or zone paths, duplicate asset or level names, a re-declared
grid axis, a version line outside the entry.

A layer is not independently checkable — always check the entry.

## What NOT to write

- Walls between touching spaces (derived). Floors, ceilings and roofs (from
  `slab:` and `h:`). Any coordinate for a wall, door or room shape.
- The same definition twice: re-declaring a space, boundary, level or asset is a
  duplicate error, not an update.
- Digits-only values where you meant text: `name:0123` becomes the number 123,
  and quoting does not prevent it. Quote any value containing a space or `#`
  (`name:"Living and dining"`). The building-wide `name` STATEMENT takes the
  whole rest of the line and needs no quotes.
- The same key twice on one line (an error — there is no last-wins).

## The site, when you need one

A site is not a rectangle attribute. It is a `zone` marked `site:1`, the
outside split into named `outside:1` spaces (a road carries `road:<mm>`), and —
optionally — real outdoor spaces under `/site` which need an explicit
`level:` because `/site` is not a level name:

```muro-part
space /out/road name:South-road road:6000 outside:1
space /out/n name:North-neighbour outside:1
zone /site name:Site site:1 area:48.00
space /site/approach yard X1..X3 Y1-1200..Y1 level:L1 name:Approach
boundary /site/approach /out/road edge:S t:120 spec:Fence air:1 h:1200
```

Only then does `koyu site` have coverage and floor-area ratio to report. If the
brief does not turn on the site, leave all of this out — the building alone
checks green.

For muro 2.0.0 use the same path sequence in building paths and detail marks. Start with a point, then append a point for a straight segment, `arc via end` or `cubic c1 c2 end`. A building cubic starts and ends on grid intersections. Enter controls in local millimetres along the chord and to its left. Use `line /path` on the matching boundary. The chord can be vertical or diagonal in plan. A roof accepts rows of `surface` points in a rectangular bicubic control net. See the paths and roof references for supported combinations. Inside a detail use `bind opening width:R.x-L.x bottom:S.y top:H.y`, `bind ceiling height:C.y` or `match wall.faces A B` with earlier points. A host ceiling read needs no ceiling binding. Omit an explicit sill on a bound window in muro 2.0 and 2.0.0. On an ordinary window or door in muro 2.0.0 the sill sets the opening bottom. The full frame must clear the adjacent finished faces. Write wall stations in order of increasing height. A bare upper chord translates the base. An upper chain or named path supplies its own shape. Opening and seg widths refer to the base length. Keep intermediate bends between the local finishes. The optional roof child `tolerance` sets the surface residual limit in millimetres.

## Opening profiles in muro 2.1.0

A standalone `detail Bead` needs a local part and no host. Declare it before the receiving detail or joint. Use `use West Bead P at:A angle:30` to rotate the section of P counterclockwise at an earlier named point in the receiving view. `mirror:y` negates local y before rotation. With neither option a bound opening point keeps its default orientation. The placement is local to that cut. Reference `West.p1` for a dimension on the receiving sheet.

For an opening bound in plan and section, write a single `section` inside a `part` block to span the width, or `plan` to span the height. Limit the span with `extend 120..480` or keep the view with `extend local`. Inline parts stay local. Read `host.width`, `host.height`, `host.sill` and `host.head` from placement inputs or type defaults before binding. Supply a width when reading it. Check OPN14 for overridden dimensions and compare the cuts and dimensions after any change.

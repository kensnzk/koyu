---
name: koyu-author
description: Write a new muro building from spatial and dimensional inputs, including grids, levels, curves, roof surfaces and attached details.
---

# Writing muro

muro describes a building by its **spaces** and the **relations between them**.
A wall is not drawn: it is the boundary between two spaces, derived from where
they touch. Floors and ceilings come from `slab:` and `h:`. Openings are cut
into boundaries. You write the spatial configuration; the geometry is generated.

**What this skill covers is the notation.** Which rooms a building should have,
how big they should be and what opens onto what are architectural decisions, and
they stay yours — koyu neither supplies them nor checks them, and the answers
depend on where you are building in a way the notation never does. What follows
is how to write a decision down so that koyu accepts it and derives the form you
meant.

| What you were asked for | Where to go |
|---|---|
| A single-storey building, or a change to one | This file is enough. Start below. |
| Two or more storeys | This file — see *More than one storey*. |
| Sites, zones, courtyards, L-shaped rooms, level ranges, assets | [REFERENCE.md](REFERENCE.md), the section by that name |
| A check error naming syntax you do not recognise | [REFERENCE.md](REFERENCE.md) |

Two facts about the notation decide whether what you write means what you meant:

- **Two touching spaces with nothing declared between them are already a wall.**
  Never write walls → declare a `boundary` only to open it, to put a door or
  window in it, or to give it thickness.
- **A derived wall has no door, so nobody can pass it.** Which rooms open onto
  which is your decision; the notation only records it. Declare the boundary and
  put a door on it, or the room is sealed — and `check` will not say a word.

## A whole small building

```muro
muro 2.1.0
name Flat on a tight site
unit mm

grid X 0 7000
grid Y 0 1800 5100

level L1 0 h:2400 slab:150

band X X1..X2 Y1..Y2
  space /L1/entry hall w:1500 name:Entrance
  space /L1/wc    wc   w:900  name:WC
  space /L1/wash  wash w:1500 name:Washroom
  space /L1/bath  bath w:rest name:Bathroom

band X X1..X2 Y2..Y3
  space /L1/ldk ldk  w:rest name:LDK daylight:1
  space /L1/bed room w:2800 name:Bedroom daylight:1

space /out name:Outside outside:1

boundary /L1/entry /out t:120
  door w:900 edge:S name:Front
boundary /L1/entry /L1/ldk type:open
boundary /L1/ldk /L1/wc t:100
  door w:700
boundary /L1/ldk /L1/wash t:100
  door w:750
boundary /L1/wash /L1/bath t:100
  door w:750
boundary /L1/ldk /L1/bed t:100
  door w:900
boundary /L1/ldk /out t:120
  window w:2400 edge:N sill:400 h:2000
boundary /L1/bed /out t:120
  window w:1600 edge:N sill:800 h:1400
boundary /L1/wc /out
boundary /L1/wash /out
boundary /L1/bath /out
```

A room marked `daylight:1` is a habitable room, so `validate` will ask it for a
window — which is why the bedroom has one. Everything else above generalises:

- **`band` is the move.** `band <X|Y> <Xrange> <Yrange>` divides a strip into
  spaces by width — members carry `w:<mm>`, one may carry `w:rest`, and the
  widths fill the strip exactly. "Corridor 1500, the rest is the dwelling" is a
  decision; coordinates are arithmetic. A band is **one-dimensional**: a member
  touches its two strip-neighbours plus whatever lies across the long edge — so
  a space mid-band adjoins only the two beside it. Anything that has to reach
  further runs in its own band the other way, or spans the width.
- Name every station in a family (`grid X 0:01 3600:1`) or omit all names. Automatic names are X1, X2… west→east and Y1, Y2… south→north. Offsets
  like `Y2+1800` are legal wherever a grid reference is.
- The path `/L1/name` binds the space to that level. **The type word is the
  room's purpose** — `room`, `ldk`, `hall`, `wc`, `parking`… — free vocabulary
  and **optional**. `check` reads none of it, though some `validate` rules do: a
  car park is the spaces typed `parking` or `ramp`. `name:` is the individual
  label, not the purpose. Facts of composition are declared instead: `outside:1`
  (outside the building; may have no region) and `void:1` (no floor, no area,
  impassable).
- **Every other division of the building is a namespaced key you choose** —
  `lease.category:common`, `fire.compartment:A`, `dept.name:sales` — on a space,
  or on a `zone` so that everything beneath it inherits the value. A space may
  carry as many as it likes and none of them is privileged, so write one only
  when the brief turns on that division. `koyu stats --by lease.category` totals
  the areas by it.
- Indent openings under a boundary. Resolve the width from the placement,
  type or [detail](https://docs.koyucore.dev/reference/muro/detail). When several
  segments qualify, select one with `edge:N|E|S|W`. Two openings on
  one boundary both default to the centre — separate them with `at:0.3` (a
  ratio) or `from-start:150` (gap to the near jamb in mm).
- Quote names containing spaces: `name:"Waiting room"`.

Dimensions are yours to decide. These are only the values that make an example
read as a building rather than as a diagram: `t:100` between rooms, `t:120`–`180`
to the outside; doors `w:700` wc, `w:750` bath and washroom, `w:900` rooms and
the front door; `h:2400` dwelling, `h:2700` office; `slab:150`.

## More than one storey

One layer per level, composed by the entry file. The roof is a level with no
`h:`, and the storeys are joined by a boundary between the stair spaces.

```muro-part
# main.muro — the entry holds the grid, the levels, and the imports
level L1 0 h:2700 slab:150
level L2 3000 h:2700 slab:150
level R  6000 slab:200
import ./L1.muro
import ./L2.muro
```
```muro-part
# L2.muro — its last line joins the cores; /out is declared once, in L1.muro
boundary /L1/stair /L2/stair type:stair
```

The stair spaces must overlap in plan. Write all the layers before checking —
composition is resolved at parse time, so there is nothing to gain from checking
them one at a time.

## Curved wall, ceiling region and wall base

Use Node.js 22 or later and check `koyu --version` for muro 2.1.0.
Use the local executable. In a checkout, build with `npm run build`
and substitute `node dist/cli.js` for `koyu` from that directory.

Save as `hall.muro`.

```muro
muro 2.1.0
grid X 0 3000 6000
grid Y 0 4500
level L1 0 h:3000 slab:200
level R 4000 slab:200
path /edge X1,Y1 cubic 1200,-700 4200,-500 X3,Y1
detail Base joint
  match t 100
  section part C concrete -host.half,0 host.half,0 host.half,350 -host.half,350
  section replace wall C.p1 C.p3
  section note FL C.p1 -600,240 "Floor {host.floor}"
space /out outside:1
space /L1/hall room X1..X3 Y1..Y2
  area X1+500..X2 Y1+500..Y2-500 name:drop ceiling-z:"X1+500,L1+2500 X2,L1+2800"
boundary /L1/hall /out edge:S
  line /edge
  door w:1000 h:2100
boundary /L1/hall /out edge:N
  attach foot Base at:0.5 span:900
boundary /L1/hall /out edge:W
boundary /L1/hall /out edge:E
```

```sh
koyu check hall.muro --json
koyu section hall.muro --at X2 -o hall.svg
koyu section hall.muro --detail Base --for foot -o base.svg
```

The cubic starts and ends on the grid. Its controls are millimetres
along and left of that chord. The ceiling profile spans the named drop.
The north wall accepts the base only when its thickness matches 100 mm.
`X2` intersects the door and the middle of the 900 mm attachment.
Check the section for both and the separate detail for the floor note.
Use `use Local Earlier Name` for a part or a host-independent `let` in
an earlier detail. A wall and a stair accept the same projection choices
on `attach`. Use `scope:local` for a separate detail without `bind` or
replacement. A single view requires the corresponding projection.
For a fixed detail use host coordinates by default. Write an unindented
`attach trim Trim on:/L1/room face:ceiling at:400,600,0` to follow
the ceiling underside. Room offsets follow the room's grid axes. For
a room spanning several grid frames, use a named area or a grid point.
Use `to` in the same local axes and `count` for
repetition. For a station fixed to the grid, use `on:/girder at:X2,Y2`
to sample the underside. Appending `,L1` fixes the datum at L1.
For a connection, use `on:/girder at:L1/X2/Y2` to follow a column centre
or `on:/roof at:/glass edge:W` to follow the west edge of the glass.
Use `offset:800,0` for 800 mm along the contact axis before rotation.
Loose furniture needs no attachment.
Check the cut after moving the host.
An unresolved attachment needs the correct
wall segment and station. A failed `match` requires comparing the two
dimensions with their design sources. Keep unresolved values explicit.
See [profiles and details](REFERENCE.md#local-elevations) for rotated
grids, shared parts, roofs and choices of height source.

## Check, then hand over

Run `koyu check main.muro --json` on the entry and resolve each error
at its reported layer and line. A structural check covers written
dimensions and references. A sealed room can still pass. Use
`koyu validate` for separate assessment. When drawings are part of the
request run `koyu sheet set.muro --check --json` to exercise their cuts.
Deliver the entry and every referenced file together.

## When it complains

| What it prints | What happened | Fix |
|---|---|---|
| `BND04 … do not touch` | a boundary between spaces with no shared edge — usually a band member reaching past its neighbour | check the widths sum to the strip; only one member may carry `w:rest` |
| `OPN05 … edge` | the boundary has several segments, so the opening has nowhere definite to go | add `edge:N\|E\|S\|W`, seen from the first path |
| `OPN04 … no boundary segment` | two openings landed on the same default centre | position them with `at:0.3` or `from-end:150` |
| `GEO02` | two spaces overlap on one level | bands do not overlap by construction; a hand-written region does |
| `SUF01` / `SUF02` | no ceiling height or level for a space that has a region | give the level an `h:`, or the space one |
| `REF01` | a boundary names a space that does not exist | a typo in a path, or the layer declaring it was never imported |

Worked examples that check green:
[examples/flat-1ldk.muro](examples/flat-1ldk.muro) (two bands, 33.62 m²) and
[examples/office/](examples/office/main.muro) (three layers, stair-joined,
138.24 m²). They are here to show what the notation does, not what to build.

## MCP

To confirm a declaration, call `search_documentation` with the word
as `query` and `area: "muro"`. Read the matching `id` at the returned
`version` with `get_documentation`. Neither call takes a building file.

For a connected `koyu-mcp` server, `model_summary` lists paths,
types and attachments. Call `geometry` with the building `file`,
`kind: "space"` and `ref: "/L1/hall"`. Check `details` with
`name: "Base"` for the placed section and replacement window.

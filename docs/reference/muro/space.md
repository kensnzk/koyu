---
title: space — spaces
mode: reference
---

# space — spaces

See [a complete example](../../../conformance/cases/syntax-space-ceiling/main.muro) for the surrounding declarations.

A [spatial model](mode.md) can describe allocated space before heights, slabs or boundaries are known.

```muro-part
space /L5/A/ldk ldk X1+3200..X2+3200 Y1..Y1+4000 + X2+3200..X3 Y1..Y1+2400 name:LDK floor:Oak
space /out/road-s name:South-road road:12000 outside:1
```

`space <path> [type] [regions...] [attributes...]` declares a space. **Space is the primary element** — a wall is not a possession of a space but a relation between two of them ([boundary](boundary.md)), and plans, areas and circulation are all derived from how spaces are laid out.

## Path — identity

The first positional is a path beginning with `/`, and that is the space's identity in the model.

```muro-part
space /L5/A/ldk ldk X1..X2 Y1..Y2
```

- **A path is also the hierarchy of aggregation.** Grouping by prefix is the job of a [zone](zone.md): the zone `/L5/A` has every space whose path begins `/L5/A/` beneath it.
- **An explicit `level:` takes precedence.** Otherwise, the first segment selects a declared [level](level.md), as in `/L5/A/ldk`. If it does not name a level, a space with a region needs `level:`.
- A duplicate path is an error. Under composition, the provenance of both is shown.

```text
Duplicate space path: /L1/a (first seen in floors/L1.muro at line 12)
```

Paths change when things are renamed. To join against an external register across a rename, use `uid:`.

## Type — an open vocabulary

From 1.1 the optional second positional word names the space's purpose, for example `room`, `ldk`, `kitchen` or `tenant`. If omitted, canonical JSON has no `type` key.

```muro-part
space /L1/a room X1..X2 Y1..Y2
space /L1/b X2..X3 Y1..Y2
```

[`stats`](../cli/stats.md) groups by type and a plan can display it. Core does not infer geometry from the word. A typo such as `bedrom` creates a separate group. Rules can still select by type. For example, `parkign` misses the [parking rule](../validate/access.md#access-parking), which selects `parking` and `ramp`.

For additional categories such as tenancy, department or fire compartment, use [namespaced attributes](attributes.md).

### Outside spaces and voids {#facts-of-composition-live-in-the-declaration}

Use `outside:1` for an exterior space. It may have no region. `road:` supplies the width for frontage calculations. Use `void:1` for a void without floor or ceiling. It contributes no floor area. A vertical `type:void` boundary blocks passage. [Access rules](../validate/access.md#what-counts-as-passable) differ on whether a route may cross a void.

```muro-part
space /out name:South-road road:6000 outside:1
space /L2/hole X1..X2 Y1..Y2 name:Void void:1
```

[ATT03](../diagnostics/att.md#att03) rejects `outsid:1`. [ATT02](../diagnostics/att.md#att02) rejects a value outside the allowed set. `acme.outside:1` is carried without structural effect. See [earlier type spellings](../diagnostics/ver.md#ver05).

## Grid-intersection cells

In muro 1.8, `cell:<point>;<point>;<point>…` traces the outer perimeter of one space. Each corner is the intersection of two grid lines, which may belong to different [frames](grid.md#rotated-orthogonal-frames). Each frame's offsets follow its local dimension directions. List distinct corners in perimeter order with no whitespace inside the value. The perimeter may turn inward. It must enclose positive area without crossing itself.

An indented `hole` child excludes an inner perimeter from this space. List its corners as space-separated grid points. Each inner perimeter must lie strictly inside the outer perimeter and remain separate from the other holes. A neighbouring space can occupy that region and share its edges. The declaration applies to this space on its own level.

```muro
muro 2.1.0
mode spatial
grid X 0 2000 6000 8000
grid Y 0 1000 2000 3000 6000
frame AB at:X1,Y1+4000 angle:45 A:0,2000 B:0,2000
level L1 0
space /L1/hall cell:X1,Y1;X4,Y1;X4,Y4;X3,Y4;X3,Y5;B1,Y5;X1,B1
  hole X2,Y2 X2+1000,Y2 X2+1000,Y3 X2,Y3
```

The hall has seven outer edges. The sloping edge follows B1 from Y5 to X1. The outer perimeter encloses 40 m² and the inner perimeter excludes 1 m², giving the hall a single area entry of 39 m². Plan, section and solids use this net footprint. A rectangular neighbour may meet a cell along part of a side.

Each consecutive pair of intersections defines an edge. On a sloping side, `edge:N/E/S/W` selects the dominant compass direction of the outward normal. A 45-degree tie uses north or south. An opening’s fractional position is measured along the actual wall, starting at its smaller X coordinate. A ratio or end gap requires one selected segment. Only muro 1.8 uses a grid position to distinguish several candidates. Vertical devices use rectangular enclosures aligned to the primary grid or specified as a range on a rotated orthogonal frame.

## Regions — a union of rectangles

A [sloping Y grid](grid.md) turns each range pair into a parallelogram through its four grid intersections. A `+` union can therefore allocate a skewed L-shaped room while leaving its inside corner free.

A region takes two ranges from one grid frame. Use `X?..X? Y?..Y?` on XY or `A?..A? B?..B?` on a rotated AB frame. A `+` written as its own token joins several rectangles into a union (an L shape, for instance).

```muro-part
space /L1/L ldk X1..X3 Y1..Y2 + X1..X2 Y2..Y3 name:L-shaped
```

- A descending spelling (`X2..X1`) is another way of writing the same rectangle and is normalized to ascending order.
- A zero-width region is an error.
- Overlapping rectangles in one space give [GEO01](../diagnostics/geo.md#geo01). Overlapping spaces on one level give [GEO02](../diagnostics/geo.md#geo02). Both are errors.
- The region may be omitted. An exterior (`outside:1`) can be bounded or unbounded. An aggregation-only space needs no region. A space with no region cannot carry a [subdivision](area.md).

A region needs a [level](level.md) in both modes. Without one, the space has no elevation ([SUF02](../diagnostics/suf.md#suf02)). For an indoor space with a region and known level, an unknown effective height prevents ceiling generation and gives [SUF01](../diagnostics/suf.md#suf01) in building mode. A floor with a slab can still be generated. The height check excludes voids, exterior and semi-outdoor spaces and all [spatial models](mode.md).

See [grid references and offsets](positions.md).

## Writing by dimension — band members

To divide by dimension and order rather than position, use [band](band.md). A `space` line indented under a band carries `w:` in place of a region.

```muro-part
band X X1..X3 Y1..Y2
  space /L1/ldk ldk w:3600 name:LDK
  space /L1/hall hall w:1800 name:Hall
```

`w:` may not be written on an unindented `space`. That refusal is what stops a member whose indentation was lost from passing silently as "a space with no region".

```text
✖ b5.muro:line 4: w: may not be written on space (a space written by width sits indented under band)
```

## The indented subdivision — area

An `area` indented under a `space` is an uncounted subdivision of the room: a change of floor finish, say, that appears in no area total, no room count and no graph. See [area](area.md).

## Level spans

A first segment such as `L3..L10` expands over declared levels in ascending elevation. Paths on one line must share the same span. Each expanded space receives the indented `area` lines.

```muro-part
space /L2..L9/B unit X2..X3 Y1..Y2 name:Type-B lease.category:exclusive
```

See [`stack`](stack.md) for connections across levels and [typical floors](../../howto/add-a-storey.md#repeat) for a worked example.

## The attributes

See the [space attribute table](attributes.md#space) for accepted keys and values. An unknown key without a namespace triggers [ATT03](../diagnostics/att.md#att03).

```text
✖ s1.muro:line 4: /L1/a carries heigh:, which is not in the ledger (check the spelling, or add a namespace if the value is only carried — e.g. acme.heigh:2400)
```

### Structure

Use `level:` when the first path segment does not name the correct level, as in `/site/bldg` or a dwelling spanning levels. The level must already exist. An unknown name stops parsing, for example `Undeclared level: level:L9`. Use `w:` only on a [band member](band.md).

### Interpreted

- Height may come from `h:` on the room or level, `ceiling-z:` on the room, [ceiling profile](paths.md) or [detail](detail.md). See [effective height](../api/functions.md#model).
- A missing display name defaults to the final path segment. A [`uid`](../identity.md) must be unique across spaces and zones.
- See [run defaults](vertical-circulation.md#the-attributes) for devices and dimensions. For example, `slope:6` specifies a ramp limit of 1/6.
- `use:` is retired after 1.2 ([VER07](../diagnostics/ver.md#ver07)). Use the type for purpose and namespaced keys for other groupings.

[ATT01 and ATT02](../diagnostics/att.md) cover invalid numbers and values. `daylight` has [DAY01](../diagnostics/day.md#day01). Form and ascent directions have [RUN diagnostics](../diagnostics/run.md).

```text
$ npx tsx src/cli.ts check s3.muro --json
  "code": "DAY01",
  "message": "daylight is either 1 (in scope for the daylight check) or 0 (out of scope): /L1/a carries daylight:yes",
  "code": "ATT02",
  "message": "ceiling on /L1/a is one of 0 / 1: ceiling:2",
  "code": "ATT02",
  "message": "turn on /L1/a is one of R / L: turn:X",
```

### Carry

An [`area`](area.md) can override the room's `floor:` finish over its extent. `spec:` and namespaced keys such as `acme.sensor:23` and `bems.temp:22.5` carry application data. See [inheritance](attributes.md#inheritance-and-override).

### Keys a space may not carry

- `site:` and `area:` belong to a [zone](zone.md). On a space they are ATT03.
- `underground:` belongs to a [level](level.md). On a space it is ATT03.
- `type:` belongs to a [boundary](boundary.md). A space's type is the second positional, not an attribute.

## daylight — the scope is declared

Only an explicit `daylight:1` selects the space. The value is not inherited. [`light`](../cli/light.md) measures window and floor areas. The [schematic profile](../validate/daylight.md) tests the 1/7 ratio.

```muro
muro 2.1.0
grid X 0 4000
grid Y 0 5000
level L1 0 h:2400 slab:150
space /L1/living living X1..X2 Y1..Y2 daylight:1 name:Living
space /out name:Outside outside:1
boundary /L1/living /out edge:S t:120
  window w:2400 h:1800
boundary /L1/living /out edge:E
boundary /L1/living /out edge:N
boundary /L1/living /out edge:W
```

```text
$ npx tsx src/cli.ts light d1.muro
  /L1/living	Living	window 4.32 m2 / floor 20.00 m2 = 1/4.6
1 room in daylight scope — these are numbers, not a verdict (koyu validate applies the rule)
```

## ceiling — the ceiling is an approximation

By default the ceiling follows the room's outline with its top at the effective height. Use `ceiling-z:` to specify the underside, a [profile](paths.md) for a sloping ceiling or an [area](area.md#local-elevations) for a local change. A [detail](detail.md) can also supply a ceiling height.

Write `ceiling:0` for an exposed soffit.

```muro
grid X 0 3600 7200
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2
space /L1/b room X2..X3 Y1..Y2 ceiling:0
space /out outside:1
boundary /L1/a /out
boundary /L1/b /out
```

The surfaces this model generates are these; `/L1/b` has no ceiling.

```text
floor /L1/a -150 0
ceiling /L1/a 2370 2400
roof /L1/a 2400 2600
floor /L1/b -150 0
roof /L1/b 2400 2600
```

Voids, the outside, semi-outdoor spaces and vertical circulation never get a ceiling in the first place, so `ceiling:0` is unnecessary there.

## Vertical circulation

Select one device per space ([RUN01](../diagnostics/run.md#run01)). A directional run uses a rectangular frame. A lift takes `lift:1` and a routed stair uses `stair:path`. See [vertical circulation](vertical-circulation.md) for dimensions and [named flights](vertical-circulation.md#named-flights-and-landings) for explicit riser counts.

```muro-part
space /B2..B1/ramp ramp X3..X5 Y1..Y2 name:Ramp ramp:E form:return slope:6
space /B2..B1/st stair X3..X3+2600 Y2..Y2+5400 name:Escape-stair lease.category:common stair:N form:return
space /B2..B1/ev shaft X3+2600..X3+5200 Y2..Y2+5400 name:EV lease.category:common lift:1
```

The bundled basement uses the same devices with its own display names.

```text
$ npx tsx src/cli.ts runs examples/basement/main.muro
B2→B1	lift	EV	/B2/ev
B2→B1	ramp	車路	rise 3700mm	return	slope 1/7.2	going 26800mm	/B2/ramp
B2→B1	stair	避難階段	rise 3700mm	return	21 risers of 176mm, tread 300mm	going 6000mm	/B2/st
B1→L1	lift	EV	/B1/ev
B1→L1	ramp	車路	rise 3700mm	return	slope 1/7.2	going 26800mm	/B1/ramp
B1→L1	stair	避難階段	rise 3700mm	return	21 risers of 176mm, tread 300mm	going 6000mm	/B1/st
L1→R	lift	EV	/L1/ev
```

A vertical [boundary](boundary.md) specifies the connection between storeys separately from the device geometry.

## What a space produces

[`stats`](../cli/stats.md) reports areas to wall centrelines. Indoor totals exclude voids and exterior and semi-outdoor spaces. A region adjoining an outside space across an open or `air:1` boundary is semi-outdoor.

```text
$ npx tsx src/cli.ts stats v1.muro
L1
  /L1/hall	Hall	hall	14.40 m2
  /L1/r	r	room	14.40 m2
  Subtotal 28.80 m2
L2
  /L2/void	Void	void (not counted as floor area)
  /L2/r	r	room	14.40 m2
  Subtotal 14.40 m2
Total 43.20 m2 (indoor floor area)
  hall: 14.40 m2
  room: 28.80 m2
```

In building mode, undeclared shared edges default to walls. [Spatial mode](mode.md) leaves them unresolved. See [derived form](../form/index.md) for columns at supported grid crossings and for floors, ceilings and roofs.

## To subdivide, make the parent a zone

A parent region that overlaps the rooms below its path triggers [GEO02](../diagnostics/geo.md#geo02).

```muro-bad
grid X 0 3600 7200
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/A unit X1..X3 Y1..Y2
space /L1/A/ldk ldk X1..X2 Y1..Y2
space /out outside:1
boundary /L1/A /out
boundary /L1/A/ldk /out
```

```text
✖ z1.muro:line 4: Space regions overlap: /L1/A and /L1/A/ldk
```

Use a [zone](zone.md) to group members by path without another region. See [subdividing a dwelling](../../howto/subdivide-a-unit.md).

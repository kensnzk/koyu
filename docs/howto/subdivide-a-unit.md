---
title: "Divide rooms and surfaces"
mode: howto
---

# Divide rooms and surfaces

Use spaces for separate area rows or routes. Use [`area` or `seg`](#divisions) for a change of finish or specification inside one room or wall.

Start with a dwelling declared as a single `space` that passes [`check`](../reference/cli/check.md). Note its region, including all `X?..X? Y?..Y?` rectangles. See [a complete example](../../examples/mansion.muro).

## 1. Replace the parent space with a zone {#parent-zone}

Leaving a parent `space` at `/L3/A` overlaps its child `/L3/A/ldk`.

```muro-bad
muro 1.5
name Subdividing a dwelling
unit mm

grid X 0 9600 12800
grid Y 0 5600 7600
level L3 8000 h:2500 slab:450
level L4 11000 slab:450

space /L3/A unit X1..X2 Y1..Y2 + X2..X3 Y1..Y1+2400 name:Type-A lease.category:exclusive

space /L3/A/ldk  ldk     X1+3200..X2 Y1..Y1+4000 + X2..X3 Y1..Y1+2400 name:LDK
space /L3/A/bed1 bedroom X1..X1+3200 Y1+2400..Y2 name:Bedroom-1
space /out outside:1
boundary /L3/A /out
boundary /L3/A/ldk /out
boundary /L3/A/bed1 /out
```

```text
✖ unit.muro:line 10: Space regions overlap: /L3/A and /L3/A/ldk
✖ unit.muro:line 10: Space regions overlap: /L3/A and /L3/A/bed1
```

Replace the parent with a [zone](../reference/muro/zone.md). It gathers spaces by path prefix and takes neither a type nor a region.

```muro-part
zone /L3/A name:Type-A lease.category:exclusive
```

Keeping both declarations at the same path gives ZON02.

```text
⚠ unit-clash.muro:line 10: A space shares its path with a zone (settle on one of them): /L3/A
```

## 2. Tile the dwelling's region with the children

Write the children so that the union of their regions equals the dwelling's original region. Tile to wall centrelines and the zone's derived area comes out identical to the dwelling's old area.

```muro-part
space /L3/A/ldk  ldk     X1+3200..X2 Y1..Y1+4000 + X2..X3 Y1..Y1+2400 name:LDK
space /L3/A/bed1 bedroom X1..X1+3200 Y1+2400..Y2 name:Bedroom-1
space /L3/A/bed2 bedroom X1..X1+3200 Y1..Y1+2400 name:Bedroom-2
space /L3/A/wet  wet     X1+3200..X1+8000 Y1+4000..Y2 name:Bathroom-block
space /L3/A/hall hall    X1+8000..X2 Y1+4000..Y2 name:Entry
```

L-shaped rooms are unions of rectangles, written with `+`.

## 3. Connect rooms and the entrance {#doors}

Write doors on the default walls. If the rooms meet along two edges of an L, select one with `edge:N/E/S/W`.

```muro-part
boundary /L3/A/ldk /L3/A/bed1 t:120 spec:LGS
  door w:800
boundary /L3/A/hall /L3/A/wet t:120 spec:LGS
  door w:700
```

Move the front door to the new boundary between the entry hall and the corridor.

```muro-part
boundary /L3/A/hall /L3/corridor t:180 spec:RC
  door w:900 name:A-front-door
```

## Check totals and routes {#totals}

```muro
muro 1.5
name Subdividing a dwelling
unit mm

grid X 0 9600 12800
grid Y 0 5600 7600
level L3 8000 h:2500 slab:450
level L4 11000 slab:450

zone /L3/A name:Type-A lease.category:exclusive

space /L3/A/ldk  ldk     X1+3200..X2 Y1..Y1+4000 + X2..X3 Y1..Y1+2400 name:LDK
space /L3/A/bed1 bedroom X1..X1+3200 Y1+2400..Y2 name:Bedroom-1
space /L3/A/bed2 bedroom X1..X1+3200 Y1..Y1+2400 name:Bedroom-2
space /L3/A/wet  wet     X1+3200..X1+8000 Y1+4000..Y2 name:Bathroom-block
space /L3/A/hall hall    X1+8000..X2 Y1+4000..Y2 name:Entry
space /L3/corridor corridor X1..X3 Y2..Y3 name:Internal-corridor lease.category:common
space /out outside:1

boundary /L3/A/ldk /L3/A/bed1 t:120 spec:LGS
  door w:800
boundary /L3/A/ldk /L3/A/bed2 t:120 spec:LGS
  door w:800
boundary /L3/A/ldk /L3/A/hall t:120 spec:LGS
  door w:800
boundary /L3/A/hall /L3/A/wet t:120 spec:LGS
  door w:700
boundary /L3/A/hall /L3/corridor t:180 spec:RC
  door w:900 name:A-front-door
boundary /L3/A/ldk /out
boundary /L3/A/bed1 /out
boundary /L3/A/bed2 /out
boundary /L3/A/hall /out
boundary /L3/corridor /out
```

```text
$ npx tsx src/cli.ts check unit.muro
✔ Consistent — 7 spaces / 15 boundaries
  Structural consistency only — architectural validity is what koyu validate says, separately
```

The exterior counts as a space. Of ten explicit boundaries, five face the exterior. Another five are [default walls](../reference/muro/defaults.md#boundary).

```text
$ npx tsx src/cli.ts stats unit.muro --by lease.category
L3
  /L3/A/ldk	LDK	ldk	33.28 m2
  /L3/A/bed1	Bedroom-1	bedroom	10.24 m2
  /L3/A/bed2	Bedroom-2	bedroom	7.68 m2
  /L3/A/wet	Bathroom-block	wet	7.68 m2
  /L3/A/hall	Entry	hall	2.56 m2
  /L3/corridor	Internal-corridor	corridor	25.60 m2
  Subtotal 87.04 m2
Total 87.04 m2 (indoor floor area)
By zone (counted aggregation):
  /L3/A	Type-A	61.44 m2
  ldk: 33.28 m2
  bedroom: 17.92 m2
  wet: 7.68 m2
  hall: 2.56 m2
  corridor: 25.60 m2
By lease.category: exclusive 61.44 m2 (70.6%) / common 25.60 m2 (29.4%)
```

[`stats`](../reference/cli/stats.md) preserves the dwelling total under `By zone`. Rooms inherit `lease.category:exclusive`. The type breakdown now includes `ldk`, `bedroom`, `wet` and `hall`. In `examples/tower/typical.muro`, A has rooms while B through F remain `unit` spaces.

Move `daylight:1` to each [room in scope](windows-and-daylight.md). Check the route from the corridor with [`doors`](../reference/cli/doors.md).

```text
$ npx tsx src/cli.ts doors unit.muro /L3/A/bed1 /L3/corridor
3 doors — /L3/A/bed1 → /L3/A/ldk → /L3/A/hall → /L3/corridor
```

## Rooms of known widths {#band}

For known sizes in a fixed order, use a [band](../reference/muro/band.md). Its members expand into ordinary spaces. If all sizes are explicit, their sum must match the band width. In `unit.muro`, replace the `wet` and `hall` spaces with this band.

```muro-part
band X X1+3200..X2 Y1+4000..Y2
  space /L3/A/wet  wet  w:4800 name:Bathroom-block
  space /L3/A/hall hall w:1600 name:Entry
```

## Counted and uncounted divisions {#divisions}

The first 2 m of the office has a mortar finish. Save the files below as `uncounted.muro` and `counted.muro`. Compare the first line of `koyu check` and the area rows from `koyu stats` for each. See [a complete example](../../examples/office.muro) of `area` and `seg` in a larger office.

| Declaration | Use | Effect |
|---|---|---|
| [`space`](../reference/muro/space.md) | Separate route, ceiling height, daylight scope or `lease.category:` | One area row and a graph node per space |
| [`zone`](../reference/muro/zone.md) | A dwelling, department or site | Subtotal and inherited attributes, no geometry |
| [`area`](../reference/muro/area.md) | Floor finish, furniture or equipment footprint | No new room, area row or route |
| [`seg`](../reference/muro/boundary.md#seg) | Partial wall specification or fire rating | No new room, area row or passage |

### Writing it uncounted

Indent the threshold under the office and specify a curtain wall over part of the exterior boundary.

```muro
muro 1.9
name Surface changes within a room
unit mm

grid X 0 8000
grid Y 0 5000

level L1 0 h:2700 slab:200

space /L1/office office X1..X2 Y1..Y2 name:Office floor:Carpet-tile
  area X1..X1+2000 Y1..Y2 name:Entry floor:Mortar
space /out name:Outside outside:1

boundary /L1/office /out t:180 spec:RC edge:S
  seg w:3000 from-start:2500 spec:Curtain-wall
  door w:900 h:2100 from-start:550 name:D1
boundary /L1/office /out edge:E
boundary /L1/office /out edge:N
boundary /L1/office /out edge:W
```

```text
✔ Consistent — 2 spaces / 4 boundaries
```

Only the parent region supplies the area, regardless of the number of patches.

```text
L1
  /L1/office	Office	office	40.00 m2
  Subtotal 40.00 m2
Total 40.00 m2 (indoor floor area)
  office: 40.00 m2
```

`koyu graph uncounted.muro` shows one office node, a door to the outside and three closed walls.

```text
/L1/office (Office)
  — 1 door → /out  (spec:RC)
  | wall → /out
  | wall → /out
  | wall → /out
/out (Outside)
  — 1 door → /L1/office  (spec:RC)
  | wall → /L1/office
  | wall → /L1/office
  | wall → /L1/office
```

### Writing it counted

Replace the parent with a zone and split the floor into two spaces.

```muro
muro 1.9
name Separate entry and workspace
unit mm

grid X 0 8000
grid Y 0 5000

level L1 0 h:2700 slab:200

zone /L1/office name:Office
space /L1/office/entry  hall   X1..X1+2000 Y1..Y2 name:Entry floor:Mortar
space /L1/office/floor office X1+2000..X2 Y1..Y2 name:Work floor:Carpet-tile
space /out name:Outside outside:1

boundary /L1/office/entry /L1/office/floor type:open

boundary /L1/office/entry /out t:180 spec:RC edge:S
  door w:900 h:2100 name:D1
boundary /L1/office/floor /out t:180 spec:RC edge:S
boundary /L1/office/entry /out edge:N
boundary /L1/office/entry /out edge:W
boundary /L1/office/floor /out edge:E
boundary /L1/office/floor /out edge:N
```

```text
✔ Consistent — 3 spaces / 7 boundaries
```

The schedule now has two rows with the same 40.00 m² subtotal.

```text
L1
  /L1/office/entry	Entry	hall	10.00 m2
  /L1/office/floor	Work	office	30.00 m2
  Subtotal 40.00 m2
Total 40.00 m2 (indoor floor area)
By zone (counted aggregation):
  /L1/office	Office	40.00 m2
  hall: 10.00 m2
  office: 30.00 m2
```

Start on the working floor with `koyu doors counted.muro /L1/office/floor /out`.

```text
1 door — /L1/office/floor → /L1/office/entry → /out
```

```muro-part
boundary /L1/office/entry /L1/office/floor type:open
```

Without `type:open` or a door, the default wall seals the working floor.

### Area attributes and extent {#area-limits}

Use `name:`, `floor:`, `spec:` or namespaced attributes on an area. For local elevations and component placement see [area keys](../reference/muro/area.md#attributes). Room keys such as `daylight:` and `h:` are invalid. Add `h:2200` to the `area` in `uncounted.muro` and save it as `ar.muro`.

```text
✖ ar.muro:line 11: area (/L1/office) carries h:, which is not in the ledger (check the spelling, or add a namespace if the value is only carried — e.g. acme.h:2200)
```

The parent must have a region, so `/out` cannot host this patch. Boundaries, doors and windows belong to spaces. Use one extent per area, with separate lines for several rectangles instead of a `+` union. Muro 2.0 also allows [polygon and path extents](../reference/muro/area.md#region). An area name must be unique in its space for later layer edits.

### Wall intervals and reversing a split {#wall-intervals}

```muro-part
boundary /L1/office /out t:180 spec:RC edge:S
  seg w:3000 from-start:2500 spec:Curtain-wall
  door w:900 h:2100 from-start:550 name:D1
```

This `seg` replaces `spec` over 3000 mm of the south wall. Placement uses the opening checks for `w`, `at` and `edge` in the same order. It makes no hole and leaves `doors` unchanged. Use a door for passage.

To reverse the split, merge the spaces, remove the redundant zone and indent the threshold as an `area`. Both edits appear in [canonical JSON](../reference/json/index.md) and `koyu diff`.

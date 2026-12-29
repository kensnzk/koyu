---
title: Common traps
mode: howto
---

# Common traps

Use these examples to reproduce and fix common errors. Start with the [symptom index](by-symptom.md) to find a message. See [a complete example](../../examples/two-rooms.muro) for surrounding declarations. Output excerpts shorten absolute paths.

## 1. Undefined grid line name

Missing grid lines and references before declaration can produce the same message.

```muro-bad
level L1 0
space /L1/a room X1..X2 Y1..Y2
```

```text
✖ nogrid.muro:line 2: Undefined grid line name: X1
```

```muro-bad
space /L1/a room X1..X2 Y1..Y2
grid X 0 3600
grid Y 0 4000
level L1 0
```

```text
✖ order.muro:line 1: Undefined grid line name: X1
```

Put grids and levels before the lines using them. They can be in a layer imported before use.

```muro-part
grid X 0 3600
grid Y 0 4000
level L1 0
```

Check spelling and range too. `grid X 0 3600 7200` defines only X1, X2 and X3.

## 2. The spaces do not touch

```muro-bad
grid X 0 3600 7200
grid Y 0 4000 8000
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2
space /L1/b room X2..X3 Y2..Y3
space /out outside:1
boundary /L1/a /L1/b t:120
boundary /L1/a /out
boundary /L1/b /out
```

```text
✖ corner.muro:line 7: The spaces do not touch, so no boundary can be derived: /L1/a | /L1/b
```

```text
        X1        X2        X3
  Y3     +---------+---------+
         |         |   /L1/b |
  Y2     +---------●---------+
         | /L1/a   |
  Y1     +---------+
```

The corner marked `●` has no length. Extend one rectangle to share an edge, or remove the boundary.

## 3. Pick an edge

A corner room may face the exterior on several sides.

```muro-bad
grid X 0 3600
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/living living X1..X2 Y1..Y2 name:居間
space /out name:外部 outside:1
boundary /L1/living /out t:150
  door w:900
```

```text
✖ edge.muro:line 7: There is more than one boundary segment; pick an edge with edge:N/E/S/W (/L1/living | /out)
```

Select the opening's segment with `edge:`.

```muro-part
boundary /L1/living /out t:150
  door w:900 edge:S
```

Read the [direction](../reference/muro/orientation.md) from the first space with a region. [Azimuth](../reference/muro/origin.md#azimuth) leaves these axes unchanged. To restrict the entire boundary, set `edge:` on the boundary itself.

## 4. A region is given as two ranges

A rectangular region needs a range on each axis.

```muro-bad
grid X 0 3600
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/a room X1..X2
```

```text
✖ region.muro:line 4: A region is given as two ranges, X?..X? and Y?..Y?
```

Supply the missing range.

```muro-part
space /L1/a room X1..X2 Y1..Y2
```

The [space type](../reference/muro/space.md) is optional from 1.1. For example, `space /L1/a X1..X2 Y1..Y2` needs no label.

## 5. Space regions overlap

The parent dwelling and its rooms occupy the same floor area.

```muro-bad
grid X 0 3600 7200
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/home unit X1..X3 Y1..Y2 name:住戸
space /L1/home/ldk ldk X1..X2 Y1..Y2 name:LDK
space /out outside:1
boundary /L1/home /out
boundary /L1/home/ldk /out
```

```text
✖ overlap.muro:line 4: Space regions overlap: /L1/home and /L1/home/ldk
```

Change the parent to a `zone`. It groups members by path and sums their indoor areas without adding another region.

```muro
grid X 0 3600 7200
grid Y 0 4000
level L1 0 h:2400 slab:150
zone /L1/home name:住戸
space /L1/home/ldk ldk X1..X2 Y1..Y2 name:LDK
space /L1/home/bed bedroom X2..X3 Y1..Y2 name:寝室
space /out outside:1
boundary /L1/home/ldk /out
boundary /L1/home/bed /out
```

```text
✔ Consistent — 3 spaces / 3 boundaries
```

See [counted and uncounted divisions](subdivide-a-unit.md#divisions).

## 6. References an undefined space

```muro-bad
grid X 0 3600 7200
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2
space /L1/b room X2..X3 Y1..Y2
space /out outside:1
boundary /L1/a /L1/bath t:120
boundary /L1/a /out
boundary /L1/b /out
```

```text
✖ ref.muro:line 7: References an undefined space: /L1/bath
```

Check the path at the reported location and confirm that the entry imports the layer defining the space.

## 7. The level cannot be determined

A path starting with `/L1/` cannot declare a level.

```muro-bad
grid X 0 3600
grid Y 0 4000
space /L1/a room X1..X2 Y1..Y2
```

```text
✖ nolevel.muro:line 3: /L1/a has a region, but its level cannot be determined (give it at the head of the path or with level:)
```

Declare `level` before its first use. Without a level elevation the space has no vertical position and this check exits 1.

```muro-part
grid X 0 3600
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2
```

For a path such as `/home/bed1`, specify `level:L1` on the space.

## 8. plan throws a stack trace

With no declared levels, `plan` exits 1. The example above also fails `check`. An [empty file](#12-an-empty-file-is-green-too) passes `check` and still gives the same plan error.

```sh
koyu plan nolevel.muro -o out.svg
```

```text
Error: No level is defined
```

Add a level, for example `level L1 0 h:2400 slab:150`. A declared level also needs drawable geometry. For example, `koyu plan examples/office.muro -l R` exits 1.

```text
Error: There is no geometry to draw on level R
```

An unknown level name gives a separate error.

```text
Undeclared level: l2 (declared: L1 L2 R)
```

The command exits 2 and lists the declared names. Check case with `koyu levels`.

## 9. Green, and no way out

Building mode derives walls without adding doors.

```muro
muro 1.5
name 密封された二室
unit mm
grid X 0 3600 7200
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2 name:居室A
space /L1/b room X2..X3 Y1..Y2 name:居室B
space /out name:外部 outside:1
boundary /L1/a /out t:150 spec:EW edge:W
boundary /L1/b /out t:150 spec:EW edge:E
boundary /L1/a /out edge:S
boundary /L1/a /out edge:N
boundary /L1/b /out edge:S
boundary /L1/b /out edge:N
```

```text
✔ Consistent — 3 spaces / 7 boundaries
```

```text
Cannot reach /out from /L1/a
```

Inspect both paths with `graph`. A missing endpoint gives the same route error.

```text
/L1/a (居室A)
  | wall → /out  (spec:EW)
  | wall → /out
  | wall → /out
  | wall → /L1/b
/L1/b (居室B)
  | wall → /out  (spec:EW)
  | wall → /out
  | wall → /out
  | wall → /L1/a
/out (外部)
  | wall → /L1/a  (spec:EW)
  | wall → /L1/b  (spec:EW)
  | wall → /L1/a
  | wall → /L1/a
  | wall → /L1/b
  | wall → /L1/b
```

In this file the internal wall is derived. The exterior walls are declared, including the ones without a `spec:`. Add a door to connect the rooms.

```muro-part
boundary /L1/a /L1/b t:120 spec:LGS
  door w:800
```

A route to `/out` also needs an exterior connection. See [the two-room example](../examples/two-rooms.md).

## 10. The exterior wall is there, but nobody named it

[BND08](../reference/diagnostics/bnd.md#bnd08) identifies unnamed exterior contacts in building mode.

```muro-warn
muro 1.5
grid X 0 3600 7200
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2 name:居室A
space /L1/b room X2..X3 Y1..Y2 name:居室B
```

```text
⚠ …/rooms.muro:line 5: A default wall was derived where /L1/a faces the outside: S 3600mm / N 3600mm / W 4000mm (11200mm over 3 runs) — write a boundary to say which outside it faces
⚠ …/rooms.muro:line 6: A default wall was derived where /L1/b faces the outside: S 3600mm / E 4000mm / N 3600mm (11200mm over 3 runs) — write a boundary to say which outside it faces
✔ Consistent — 2 spaces / 3 boundaries (2 warnings)
```

There is one internal wall and an exterior boundary for each room. Name the adjoining outside spaces, such as a street or garden, and connect each exposed room.

```muro-part
space /out name:外部 outside:1
boundary /L1/a /out t:150 spec:EW
boundary /L1/b /out t:150 spec:EW
```

`boundary /L1/a /out edge:S` covers only the south run. The north and west contacts still trigger BND08.

## 11. An attribute has no effect

A misspelled, unnamespaced key can trigger [ATT03](../reference/diagnostics/att.md#att03).

```text
✖ att.muro:line 4: /L1/bath carries nmae:, which is not in the ledger (check the spelling, or add a namespace if the value is only carried — e.g. acme.nmae:浴室)
```

From 1.1, labels such as `hall`, `wet`, `room`, `ldk`, `exterior` and `void` do not set structural flags. Use `outside:1` for exterior space and `void:1` for a void without a floor. See [VER05](../reference/diagnostics/ver.md#ver05) for earlier files.

Set `daylight:1` to include the space in daylight measurements.

```muro-part
space /L1/bath wet X1..X2 Y1..Y2 name:浴室 daylight:1
```

```text
  /L1/bath	浴室	window 0.00 m2 / floor 14.40 m2 = no window
1 room in daylight scope — these are numbers, not a verdict (koyu validate applies the rule)
```

Remove `daylight:1` without changing `wet`.

```text
Nothing is in daylight scope (write daylight:1 on the rooms to be judged)
```

Check the [attribute table](../reference/muro/attributes.md) and trace the winning value with `koyu layers --attrs`.

## 12. An empty file is green too

```text
✔ Consistent — 0 spaces / 0 boundaries
```

No declarations can mean no contradictions.

```text
Total 0.00 m2 (indoor floor area)
```

Confirm the contents with `stats` for areas, `graph` for adjacency, `doors` for routes, `light` for daylight and `site` for the site.

## 13. Two places give different boundary counts

Use `rooms.muro` from [the exterior example](#10-the-exterior-wall-is-there-but-nobody-named-it) before adding `/out`. Compare the summary from `check` with `boundaries` in `json`.

```text
✔ Consistent — 2 spaces / 3 boundaries (2 warnings)
```

```text
  "boundaries": []
```

`check` counts the internal wall and two derived exterior boundaries. [Canonical JSON](../reference/json/index.md) stores only written boundaries. Use `graph` to see the composed relations.

[Code index](../reference/diagnostics/index.md) · [Scope](../reference/scope.md)

---
title: two-rooms — the smallest unit of the notation
mode: reference
---

# two-rooms — the smallest unit of the notation

The building in `examples/two-rooms.muro` has two rooms. Each has an exterior window. A door connects the rooms and a second door opens to the exterior.

![two-rooms L1](../img/two-rooms.svg)

## Building source {#source}

The file below omits introductory comments. Each [space](../reference/muro/space.md) has a path. Here the two rooms use a type and rectangular regions. Each [door](../reference/muro/door.md) or [window](../reference/muro/window.md) is indented under its boundary. `/out` names the exterior.

```muro
muro 2.1.0
name 二室
unit mm

grid X 0 3600 7200
grid Y 0 4500
level L1 0 h:2400 slab:150

space /L1/a room X1..X2 Y1..Y2 name:居室A daylight:1
space /L1/b room X2..X3 Y1..Y2 name:居室B daylight:1
space /out name:外部 outside:1

boundary /L1/a /L1/b t:120 spec:PW1
  door w:780 h:2000

boundary /L1/a /out t:150 spec:EW1 fire:60
  window w:2600 h:1100 edge:S name:腰窓
boundary /L1/b /out t:150 spec:EW1 fire:60
  door w:900 h:2100 edge:S name:玄関
  window w:2600 h:1100 edge:E name:腰窓
```

The rectangles meet along X2 over Y1..Y2. The 120 mm wall extends 60 mm each side of the centreline, so each room measures 3600 × 4500 mm (16.20 m²). Removing `boundary /L1/a /L1/b` and its door leaves a default wall without passage in building mode.

Three edges of `/L1/b` face `/out`. `edge:S` selects −Y. N (+Y) and E (+X) also face `/out`. W (−X) faces `/L1/a`. `daylight:1` selects rooms for measurement. The [schematic profile](../reference/validate/daylight.md) assesses the ratio.

## Exit route {#exit-route}

Room A has no door to the outside, so the answer goes through room B.

```sh
npx tsx src/cli.ts doors examples/two-rooms.muro /L1/a /out
```

```text
2 doors — /L1/a → /L1/b → /out
```

## Adjacency {#adjacency}

A closed wall blocks passage. Crossing a door adds one to the route’s door count.

```sh
npx tsx src/cli.ts graph examples/two-rooms.muro
```

```text
/L1/a (居室A)
  — 1 door → /L1/b  (spec:PW1)
  | wall → /out  (spec:EW1 fire:60)
/L1/b (居室B)
  — 1 door → /L1/a  (spec:PW1)
  — 1 door → /out  (spec:EW1 fire:60)
/out (外部)
  | wall → /L1/a  (spec:EW1 fire:60)
  — 1 door → /L1/b  (spec:EW1 fire:60)
```

Windows never appear as edges. A `window` contributes no passable connection.

## Room areas {#room-areas}

```sh
npx tsx src/cli.ts stats examples/two-rooms.muro
```

```text
L1
  /L1/a	居室A	room	16.20 m2
  /L1/b	居室B	room	16.20 m2
  Subtotal 32.40 m2
Total 32.40 m2 (indoor floor area)
  room: 32.40 m2
```

## Effective window area {#effective-window-area}

```sh
npx tsx src/cli.ts light examples/two-rooms.muro
```

```text
  /L1/a	居室A	window 2.86 m2 / floor 16.20 m2 = 1/5.7
  /L1/b	居室B	window 2.86 m2 / floor 16.20 m2 = 1/5.7
2 rooms in daylight scope — these are numbers, not a verdict (koyu validate applies the rule)
```

The 2.86 m² of window came from 2600 × 1100. **The number 2.86 appears nowhere in the source.**

**Related** · [office](office.md) · [koyu measured against IFC](vs-ifc.md)

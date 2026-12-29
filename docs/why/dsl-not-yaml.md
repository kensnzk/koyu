---
title: Notation format comparison
mode: explanation
---

# Notation format comparison

Muro keeps paths, dimensions and edits close to the declaration they affect so people and agents can review a change in context. Compare [a complete example](../../examples/two-rooms.muro) with the YAML representation below.

## The same two rooms, written both ways

This example uses the same rooms as `examples/two-rooms.muro` with English names and a muro 1.5 header.

```muro
muro 1.5
name Two-rooms
unit mm
grid X 0 3600 7200
grid Y 0 4500
level L1 0 h:2400 slab:150
space /L1/a room X1..X2 Y1..Y2 name:Room-A daylight:1
space /L1/b room X2..X3 Y1..Y2 name:Room-B daylight:1
space /out name:Outside outside:1
boundary /L1/a /L1/b t:120 spec:PW1
  door w:780 h:2000
boundary /L1/a /out t:150 spec:EW1 fire:60
  window w:2600 h:1100 edge:S name:Sill-window
boundary /L1/b /out t:150 spec:EW1 fire:60
  door w:900 h:2100 edge:S name:Entrance
  window w:2600 h:1100 edge:E name:Sill-window
```

This YAML represents the same declarations. Koyu reads the muro version.

```text
muro: "1.5"
name: Two-rooms
unit: mm
grid:
  X: [0, 3600, 7200]
  Y: [0, 4500]
levels:
  - name: L1
    z: 0
    h: 2400
    slab: 150
spaces:
  - path: /L1/a
    type: room
    region: {x: [X1, X2], y: [Y1, Y2]}
    name: Room-A
    daylight: 1
  - path: /L1/b
    type: room
    region: {x: [X2, X3], y: [Y1, Y2]}
    name: Room-B
    daylight: 1
  - path: /out
    outside: 1
    name: Outside
boundaries:
  - a: /L1/a
    b: /L1/b
    t: 120
    spec: PW1
    openings:
      - kind: door
        w: 780
        h: 2000
  - a: /L1/a
    b: /out
    t: 150
    spec: EW1
    fire: 60
    openings:
      - kind: window
        w: 2600
        h: 1100
        edge: S
        name: Sill-window
  - a: /L1/b
    b: /out
    t: 150
    spec: EW1
    fire: 60
    openings:
      - kind: door
        w: 900
        h: 2100
        edge: S
        name: Entrance
      - kind: window
        w: 2600
        h: 1100
        edge: E
        name: Sill-window
```

Counts use UTF-8, LF line endings including the final newline, and o200k_base. Save the first example as `tr-a.muro` and run `koyu json tr-a.muro` to obtain the JSON.

| Format | Bytes | Lines | Tokens | vs DSL |
|---|---:|---:|---:|---:|
| DSL | 511 | 16 | **217** | 1.0x |
| YAML (same content) | 957 | 61 | 407 | **1.9x** |
| Canonical JSON (machine format) | 2,174 | 140 | 725 | 3.3x |

The YAML here uses 3.8 times as many lines and 1.9 times as many tokens. Keys such as `path:`, `type:`, `region:`, `openings:` and `kind:` spell out the structure.

## Declarations and line numbers {#declarations}

The space declaration gives the path, type and X and Y ranges, followed by attributes.

```muro-part
space /L1/a room X1..X2 Y1..Y2 name:Room-A daylight:1
```

Indentation assigns openings to the boundary.

```muro-part
boundary /L1/b /out t:150 spec:EW1 fire:60
  door w:900 h:2100 edge:S name:Entrance
  window w:2600 h:1100 edge:E name:Sill-window
```

A [duplicate boundary](silence.md#rule-3--the-same-pair-of-spaces-may-not-carry-two-boundaries) diagnostic names both lines. In the YAML example one space spans several lines.

```text
✖ b3.muro:line 8: Duplicate boundary: /L1/a | /L1/b (first seen at b3.muro:line 7)
```

## Grid edits and differences {#grid-edits}

Copy `tr-a.muro` to `tr-b.muro` and move X2 from 3600 mm to 4200 mm.

```sh
npx tsx src/cli.ts diff tr-a.muro tr-b.muro
```

```text
± grid X X2 3600 → 4200
± /L1/a: area 16.20 m2 → 18.90 m2
± /L1/b: area 16.20 m2 → 13.50 m2
```

Both rooms reference X2. Moving that grid line enlarges a and shrinks b without editing either space. To keep the entrance at a fixed distance from X2 in the 1.5 file, edit the second room’s exterior boundary.

```muro-part
boundary /L1/b /out t:150 spec:EW1 fire:60
  door w:900 h:2100 edge:S at:X2+450 name:Entrance
  window w:2600 h:1100 edge:E name:Sill-window
```

`X2+450` places the centre 450 mm from X2. From muro 1.9, `at:` takes a ratio. Use [`from-start:0`](../reference/muro/door.md#at--where-along-the-segment) here for the same 900 mm door with its left edge at X2. `X1..X2` follows both grid lines. A general-purpose format can encode the range as `"region": {"x": ["X1", "X2"]}` but still needs the grid-reference semantics.

## Repeated declarations {#repetition}

These independent fragments repeat levels, rooms and a band of rooms.

```muro-part
level L4..L10 11000 pitch:3000

space /L2..L9/A/ldk ldk X1..X3 Y1..Y2

band X X2..X4 Y4-3200..Y5
  space /L14..L19/s01 room w:5000 name:Suite-01
  space /L14..L19/s02 room w:5000 name:Suite-02
  space /L14..L19/s03 room w:rest name:Suite-03
```

In [complex](../examples/complex.md), nine space declarations cover the core on 21 levels. Three bands declare 13 hotel rooms per level across six levels, for 78 hotel rooms. `w:rest` assigns the remaining width of a band to one room. The author chooses the order and dimensions. Muro has no general macro language.

## Consumers and tooling {#tooling}

[Canonical JSON](../reference/json/index.md) lets programs read the composed model without parsing muro. The authored files preserve the layers and declare a language version. Canonical JSON has its own format version and stable bytes for equivalent compositions.

The notation requires a parser, an [editor grammar](../reference/cli/editor.md) and its own diagnostics. Readers learn the [declarations and indentation](../reference/muro/index.md). Koyu's parser has no runtime dependencies. Tests compare the grammar with the implementation and vocabulary.

---
title: Measure window area and assess daylight
mode: howto
---

# Measure window area and assess daylight

Start with a building that passes [`check`](../reference/cli/check.md). Use [`light`](../reference/cli/light.md) to measure window area and the schematic profile in [`validate`](../reference/cli/validate.md) to assess the one-seventh threshold. See [a complete example](../../examples/two-rooms.muro).

## 1. Declare that a room is in scope

Write `daylight:1` on each space with a region to include. The space type has no effect.

```muro-part
space /L1/a bedroom X1..X2 Y1..Y2 name:Bedroom daylight:1  # in scope
space /L1/b wet     X2..X3 Y1..Y2 name:Washroom            # default: out of scope
space /L1/c wet     X3..X4 Y1..Y2 name:Bathroom daylight:1 # type stays wet; judged anyway
```

Use `daylight:0` to make the default exclusion explicit. No other values are valid.

```text
✖ daylight-yes.muro:line 10: daylight is either 1 (in scope for the daylight check) or 0 (out of scope): /L1/a carries daylight:yes
✖ daylight-yes.muro:line 11: daylight is either 1 (in scope for the daylight check) or 0 (out of scope): /L1/b carries daylight:yes
```

Select an undivided `unit` to use its whole area or select the living room and bedrooms individually. In building mode, `light` exits 0 with no rooms selected. In [spatial mode](../reference/muro/mode.md), it exits 2 without evaluating daylight.

```text
$ npx tsx src/cli.ts light daylight-noscope.muro
Nothing is in daylight scope (write daylight:1 on the rooms to be judged)
```

## 2. Write `window` on a boundary that faces out

Place a [window](../reference/muro/window.md) on a boundary facing `outside:1` or a semi-outdoor space.

```muro-part
boundary /L1/a /out t:150 spec:EW
  window w:2600 h:2200 edge:S name:Sliding-window
```

## 3. Supply width and height {#3-write-both-w-and-h}

For an ordinary window, supply `w:` on the window or its [asset](../reference/muro/asset.md). If neither supplies a width, parsing stops.

```text
✖ daylight-now.muro:line 17: window requires a width w:(mm) (the asset may supply it)
```

The window or asset can also supply `h:`. If an otherwise eligible window has no resolved height, `light` skips it and flags the incomplete sum.

```text
  /L1/a	Room-A	window 0.00 m2 / floor 16.20 m2 = no window ⚠ windows without h: are not counted
```

For a [detail-bound window](../reference/muro/window.md), `light` uses the width and height resolved by the binding.

## 4. Select the exterior edge {#edge}

The boundary to a regionless space such as `/out` follows the perimeter left after contacts with other spaces. For multiple segments, choose `edge:N/E/S/W` (+Y, +X, −Y, −X respectively) from the space with a region.

```text
✖ daylight-noedge.muro:line 17: There is more than one boundary segment; pick an edge with edge:N/E/S/W (/L1/a | /out)
```

## Compare measurements and findings {#compare}

Save this example as `daylight.muro` and run `koyu light daylight.muro`.

```muro
muro 2.1.0
name Daylight practice
unit mm

grid X 0 3600 7200
grid Y 0 4500
level L1 0 h:2400 slab:150
level R 2700 slab:150

space /L1/a room X1..X2 Y1..Y2 name:Room-A daylight:1
space /L1/b room X2..X3 Y1..Y2 name:Room-B daylight:1
space /out name:Outside outside:1

boundary /L1/a /L1/b t:120
  door w:780 h:2000
boundary /L1/a /out t:150 spec:EW
  window w:2600 h:2200 edge:S name:Sliding-window
boundary /L1/b /out t:150 spec:EW
  door w:900 h:2100 edge:S from-start:450 name:Front-door
  window w:2600 h:1100 edge:E name:High-window
```

```text
$ npx tsx src/cli.ts light daylight.muro
  /L1/a	Room-A	window 5.72 m2 / floor 16.20 m2 = 1/2.8
  /L1/b	Room-B	window 2.86 m2 / floor 16.20 m2 = 1/5.7
2 rooms in daylight scope — these are numbers, not a verdict (koyu validate applies the rule)
```

Each line gives the room path, display name, effective window area, floor area and their ratio. A room with no counted window area reads `no window`.

Remove both window declarations and save the result as `daylight-none.muro`. Running `koyu light daylight-none.muro` still exits 0.

```text
  /L1/a	Room-A	window 0.00 m2 / floor 16.20 m2 = no window
  /L1/b	Room-B	window 0.00 m2 / floor 16.20 m2 = no window
2 rooms in daylight scope — these are numbers, not a verdict (koyu validate applies the rule)
```

Run the schematic profile to check the one-seventh rule. This example exits 1 with two `koyu.schematic.daylight.ratio` violations.

```sh
koyu validate daylight-none.muro --profile koyu.profile.schematic-screen --as-of 2026-08-03
```

```text
✖ [koyu.schematic.daylight.ratio] daylight-none.muro:line 10: Insufficient daylight: /L1/a — effective window 0.00 m2 < required 2.31 m2 (1/7 of the 16.20 m2 floor)
✖ [koyu.schematic.daylight.ratio] daylight-none.muro:line 11: Insufficient daylight: /L1/b — effective window 0.00 m2 < required 2.31 m2 (1/7 of the 16.20 m2 floor)
Validation — 2 violations / 0 cautions
  koyu.profile.schematic-screen@1 — 5 evaluated / 12 not applicable / 0 indeterminate / 0 error
```

## Daylight borrowed through a semi-outdoor space

For a window facing a semi-outdoor space, the factor is 0.7 if a space on a higher level overlaps it in plan. Otherwise the factor is 1.0.

A sliding window (2600×2200 = 5.72 m²) onto an open terrace counts in full.

```muro
muro 2.1.0
name Daylight through a terrace
unit mm

grid X 0 4000
grid Y 0 4000
level L1 0 h:2400 slab:150
level R 2700 slab:150

space /L1/liv living  X1..X2 Y1..Y2      name:Living-room daylight:1
space /L1/bal balcony X1..X2 Y1-1500..Y1 name:Terrace
space /out name:Outside outside:1

boundary /L1/liv /L1/bal t:100 spec:Sash
  window w:2600 h:2200
boundary /L1/bal /out edge:S t:120 spec:Balustrade air:1 h:1100
boundary /L1/liv /out
```

```text
  /L1/liv	Living-room	window 5.72 m2 / floor 16.00 m2 = 1/2.8
```

Adding a balcony directly above the terrace reduces the effective window area to 5.72 × 0.7 = 4.004 m².

```muro
muro 2.1.0
name Daylight through a terrace
unit mm

grid X 0 4000
grid Y 0 4000
level L1 0 h:2400 slab:500
level L2 2900 h:2400 slab:500
level R 5800 slab:500

space /L1/liv living  X1..X2 Y1..Y2      name:Living-room daylight:1
space /L1/bal balcony X1..X2 Y1-1500..Y1 name:Terrace
space /L2/bal balcony X1..X2 Y1-1500..Y1 name:Balcony-above
space /out name:Outside outside:1

boundary /L1/liv /L1/bal t:100 spec:Sash
  window w:2600 h:2200
boundary /L1/bal /out edge:S t:120 spec:Balustrade air:1 h:1100
boundary /L2/bal /out edge:S t:120 spec:Balustrade air:1 h:1100
boundary /L1/liv /out
```

```text
  /L1/liv	Living-room	window 4.00 m2 / floor 16.00 m2 = 1/4.0
```

**A space is semi-outdoor only when it has a region and has an `open` or `air:1` boundary to the exterior.** A balcony whose balustrade is missing its `air:1` is not semi-outdoor, and a window borrowing through it counts as zero.

```text
  /L1/liv	Living-room	window 0.00 m2 / floor 16.00 m2 = no window
1 room in daylight scope — these are numbers, not a verdict (koyu validate applies the rule)
```

## When it falls short

Each `koyu.schematic.daylight.ratio` finding lists measured and required areas. Check for missing window heights first.

- Add or enlarge windows. The sum includes all eligible boundaries of the room.
- A direct exterior window has coefficient 1.0.
- For a room outside the assessment, remove `daylight:1` or write `daylight:0`.
- Reducing the floor area increases the ratio. [Compare two room depths](choose-dimensions.md#depth).

See [assessment limits](../reference/validate/daylight.md) and [CI checks](../reference/cli/ci.md) for violations and incomplete assessments.

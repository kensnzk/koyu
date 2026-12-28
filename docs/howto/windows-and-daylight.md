---
title: Open windows and pass the daylight check
mode: howto
---

# Open windows and pass the daylight check

The fragments omit part of the input. See [a complete example](../../examples/two-rooms.muro) for the rooms and the exterior reached by the boundaries.

Use [`koyu light`](../reference/cli/light.md) to measure the effective window area in each selected room. The schematic profile in [`koyu validate`](../reference/cli/validate.md) checks whether that area reaches one seventh of the floor area.

File paths in the output below are absolute when you actually run these commands. They are shortened to bare filenames here for readability.

## Before you start

- [`koyu check`](../reference/cli/check.md) passes with zero errors.
- You have decided which rooms are to be judged. **koyu does not guess.**

## 1. Declare that a room is in scope

Write `daylight:1` on each space with a region that you want to assess. The space type has no effect on the selection.

```muro-part
space /L1/a bedroom X1..X2 Y1..Y2 name:Bedroom daylight:1  # in scope
space /L1/b wet     X2..X3 Y1..Y2 name:Washroom            # default: out of scope
space /L1/c wet     X3..X4 Y1..Y2 name:Bathroom daylight:1 # type stays wet; judged anyway
```

`daylight:0` means the same as the default, but writing it tells the reader that the exclusion was deliberate. The only values are 0 and 1.

```text
✖ daylight-yes.muro:line 10: daylight is either 1 (in scope for the daylight check) or 0 (out of scope): /L1/a carries daylight:yes
✖ daylight-yes.muro:line 11: daylight is either 1 (in scope for the daylight check) or 0 (out of scope): /L1/b carries daylight:yes
```

**Where you put `daylight:1` also decides the grain of the denominator.** Put it on an undivided `unit` and the whole dwelling is judged as one room; put it on the living room and bedrooms and each is judged separately. Both are correct — it is a choice about the resolution of the scheme.

With nothing in scope, `light` exits 0. If an expected room is missing, check its `daylight:1` declaration first.

```text
$ npx tsx src/cli.ts light daylight-noscope.muro
Nothing is in daylight scope (write daylight:1 on the rooms to be judged)
```

## 2. Write `window` on a boundary that faces out

A window counts only when it faces an outside space (`outside:1`) or a semi-outdoor space.

```muro-part
boundary /L1/a /out t:150 spec:EW
  window w:2600 h:2200 edge:S name:Sliding-window
```

The attributes a window accepts are in [window](../reference/muro/window.md).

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

## 4. Pick the edge with `edge:` when the perimeter breaks into pieces

A boundary with a space that has no region — `/out` and its like — is whatever is left of the room's perimeter after the parts touching other spaces are removed, and it usually falls on several sides. Say which with `edge:N/E/S/W`. N is +Y, S is −Y, E is +X, W is −X, read from the rectangle of the space **written first** on the boundary line.

```text
✖ daylight-noedge.muro:line 17: There is more than one boundary segment; pick an edge with edge:N/E/S/W (/L1/a | /out)
```

## Check it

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

Each `koyu.schematic.daylight.ratio` finding gives the measured and required areas. Check for a missing height before changing dimensions.

- **Enlarge the window, or add more of them.** Effective window area is the sum over every boundary of that space.
- **If it borrows through a semi-outdoor space, move the window onto a boundary that faces the exterior directly.** The coefficient becomes 1.0.
- **If the room need not be judged, drop `daylight:1`.** Write `daylight:0` to keep the intent visible.
- **Make the floor smaller.** One-seventh is a ratio of areas, so a deep room can fail even with glazing across its whole face. [What koyu derives from the dimensions you write](choose-dimensions.md) runs the same window against two depths.

The [daylight rule](../reference/validate/daylight.md) describes the limits of this schematic assessment. Use [`validate` in CI](../reference/cli/ci.md) to catch violations and incomplete assessments.

## Next

- [Subdivide a dwelling into rooms](subdivide-a-unit.md) — subdividing moves the daylight declaration too
- [Describe a site](describe-a-site.md) — a garden being open to the sky is what sets the coefficient
- [Find spaces you cannot reach](find-unreachable.md) — a balcony with only a window cannot be stepped onto

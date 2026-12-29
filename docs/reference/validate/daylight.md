---
title: Daylight — daylight.ratio / daylight.unknown
mode: reference
---

# Daylight — daylight.ratio / daylight.unknown

The schematic profile assesses each space with a region and `daylight:1`. Select a whole dwelling or individual rooms. Types such as `room` or `storage` do not select them. The default is `0` (excluded). Other values such as `daylight:yes` give [DAY01](../diagnostics/day.md#day01).

## Measured area and required area {#areas}

[`light`](../cli/light.md) measures floor area to wall centrelines and sums effective window area in m² using the [exposure coefficients](../muro/window.md#the-daylight-coefficient). The schematic profile requires at least one seventh of that floor area.

It applies no further corrections, use-specific ratios or building applicability tests. Its findings do not establish regulatory compliance.

## `koyu.schematic.daylight.ratio` — insufficient daylight {#daylight-ratio}

`violation`

The effective window area is below one seventh of the floor area.

```muro-fail
muro 1.5
grid X 0 3600
grid Y 0 4500
level L1 0 h:2400 slab:150
space /out outside:1
space /L1/a room X1..X2 Y1..Y2 daylight:1
boundary /L1/a /out t:150
  window w:600 h:600 edge:S
  door w:900 edge:N
```

```text
✖ [koyu.schematic.daylight.ratio] main.muro:line 6: Insufficient daylight: /L1/a — effective window 0.36 m2 < required 2.31 m2 (1/7 of the 16.20 m2 floor)
Validation — 1 violation / 0 cautions
```

A 600×600 window is 0.36 m²; the floor is 3600×4500 = 16.20 m², so 2.31 m² is required. **It is short by an order of magnitude.**

**Fix** — enlarge the windows or add more. Check that `h:` has not been forgotten (if it has, the `koyu.schematic.daylight.unknown` below will be there too). If the space does not need the question asked of it, drop `daylight:1`.

[`koyu light`](../cli/light.md) lays the numbers out room by room so you can see how far short you are.

### Under a balcony the factor is 0.7

The same window through a balcony with a floor above it is multiplied by 0.7.

```muro-fail
muro 1.5
grid X 0 3600 5400
grid Y 0 4500
level L1 0 h:2400 slab:150
level L2 2550 h:2400 slab:150
space /out outside:1
space /L1/a room X1..X2 Y1..Y2 daylight:1
space /L1/b balcony X2..X3 Y1..Y2
space /L2/a room X2..X3 Y1..Y2
boundary /L1/b /out type:open
boundary /L1/a /L1/b t:150
  window w:2400 h:1200
boundary /L1/a /out t:150
  door w:900 edge:N
boundary /L2/a /out t:150
  door w:900 edge:N
```

```text
✖ [koyu.schematic.daylight.ratio] main.muro:line 7: Insufficient daylight: /L1/a — effective window 2.02 m2 < required 2.31 m2 (1/7 of the 16.20 m2 floor)
Validation — 1 violation / 0 cautions
```

The window is 2400×1200 = 2.88 m², but `/L2/a` sits on top of the balcony, so 2.88 × 0.7 = 2.02 m², short of the 2.31 m² required. Remove `/L2/a` and the same window counts as 2.88 m² and the judgement passes — **what sits above the balcony decides the daylight of the room below it.**

## `koyu.schematic.daylight.unknown` — the window area is not fully counted {#daylight-unknown}

`caution`

A window with a positive exposure factor has no resolved height.

```muro-caution
muro 1.5
grid X 0 3600
grid Y 0 4500
level L1 0 h:2400 slab:150
space /out outside:1
space /L1/a room X1..X2 Y1..Y2 daylight:1
boundary /L1/a /out t:150
  window w:2400 h:1200 edge:S
  window w:600 edge:E
  door w:900 edge:N
```

```text
⚠ [koyu.schematic.daylight.unknown] main.muro:line 6: Window area is not fully counted: /L1/a has a window without h: (write h: on it)
Validation — 0 violations / 1 caution
```

Resolve the height from the [placement, type or detail binding](../muro/window.md#write-both-w-and-h). A fallback height used for drawing does not enter the daylight calculation. The caution identifies the incomplete sum.

Here the south window alone (2.88 m²) already clears one seventh, so no `koyu.schematic.daylight.ratio` appears. Both can appear together, and if every window lacks `h:` the effective area is 0.00 m² and `koyu.schematic.daylight.ratio` comes with it.

Only windows on boundaries **whose factor is not zero** are counted. A window facing an indoor neighbour without `h:` says nothing, because it was never going to be counted.

**Fix** — write `h:` on that window. If it has nothing to do with daylight (an inspection hatch in a cupboard, say), drop `daylight:1` from the space instead.

---
title: "Add, connect and repeat storeys"
mode: howto
---

# Add, connect and repeat storeys

Start with one storey that passes [`koyu check`](../reference/cli/check.md). Locate `grid` and `level` in the [entry or imported layers](split-into-layers.md). See [a complete example](../../examples/steps/06-finished.muro) for the finished house.

For other layouts, [connect several levels](#connect) or [repeat a typical floor](#repeat).

## 1. Declare the level

Declare each [level](../reference/muro/level.md) once before use, either in the entry file or in an earlier imported layer. Set `z` in millimetres above datum, `h:` for the standard ceiling height and `slab:` for the floor construction.

```muro-part
level L1 0    h:2400 slab:150
level L2 2900 h:2400 slab:500
level R  5800 slab:500
```

Include the upper datum `R` even without rooms there. Its elevation minus L2's gives the top storey height. Without an upper datum, this height cannot bound the ceiling check.

## 2. Write the spaces on the new storey

Start the path with a declared level.

```muro-part
space /L2/bed  bedroom X1..X2 Y1..Y3 name:Main-bedroom
space /L2/hall hall    X2..X3 Y2..Y3 name:Upper-hall
```

For a dwelling-first path such as `/home/bed1`, supply `level:`.

```muro-part
space /home/bed1 bedroom X1..X2 Y1..Y3 level:L2 name:Main-bedroom
```

A region without a resolvable level gives SUF02. The path `/L2/…` alone cannot declare `level L2 2900`.

```text
✖ nolevel.muro:line 10: /home/a has a region, but its level cannot be determined (give it at the head of the path or with level:)
```

## 3. Connect the stair and add doors {#stair-doors}

Connect the stair spaces. This example keeps cross-storey relations in the entry file.

```muro-part
boundary /L1/hall /L2/hall type:stair
```

Touching rooms default to a closed wall. Add doors to the stair hall.

```muro-part
boundary /L2/bed /L2/hall t:120
  door w:800
```

## Check heights and access {#check-storeys}

Save the complete example as `two.muro`.

```muro
muro 1.5
name Two storeys
unit mm

grid X 0 3640 7280
grid Y 0 3640 7280

level L1 0 h:2400 slab:150
level L2 2900 h:2400 slab:500
level R  5800 slab:500

space /L1/ldk  ldk     X1..X2 Y1..Y3 + X2..X3 Y1..Y2 name:LDK
space /L1/hall hall    X2..X3 Y2..Y3 name:Entry-and-stair
space /L2/bed  bedroom X1..X2 Y1..Y3 name:Main-bedroom
space /L2/hall hall    X2..X3 Y2..Y3 name:Upper-hall
space /L2/void         X2..X3 Y1..Y2 name:Over-the-living-room void:1
space /out name:Outside outside:1

boundary /L1/ldk /L1/hall t:120
  door w:800 edge:E
boundary /L1/hall /out edge:E t:150 spec:EW
  door w:900 name:Front-door
boundary /L2/bed /L2/hall t:120
  door w:800

boundary /L1/hall /L2/hall type:stair
boundary /L1/ldk /L2/void type:void
boundary /L1/ldk /out
boundary /L1/hall /out edge:N
boundary /L2/bed /out
boundary /L2/hall /out
boundary /L2/void /out
```

```sh
npx tsx src/cli.ts check two.muro
```

```text
✔ Consistent — 6 spaces / 12 boundaries
  Structural consistency only — architectural validity is what koyu validate says, separately
```

Read the arrow line in [`levels`](../reference/cli/levels.md) to compare the ceiling height plus the upper slab with the storey height.

```text
$ npx tsx src/cli.ts levels two.muro
R	z:5800	slab:500
L2	z:2900	h:2400	slab:500
  ↑ storey height 2900 = ceiling 2400 + slab 500
L1	z:0	h:2400	slab:150
  ↑ storey height 2900 = ceiling 2400 + slab 500
```

[`doors`](../reference/cli/doors.md) reports a route through the fewest doors.

```text
$ npx tsx src/cli.ts doors two.muro /L2/bed /out
2 doors — /L2/bed → /L2/hall → /L1/hall → /out
```

Remove the vertical boundary from step 3. The file still passes `check` but upstairs is unreachable.

```text
$ npx tsx src/cli.ts check two-sealed.muro
✔ Consistent — 6 spaces / 11 boundaries
  Structural consistency only — architectural validity is what koyu validate says, separately

$ npx tsx src/cli.ts doors two-sealed.muro /L2/bed /out
Cannot reach /out from /L2/bed
```

Use [`validate`](../reference/cli/validate.md) to [find sealed rooms](find-unreachable.md).

## Height and slab diagnostics {#height-checks}

Use `check --json` to identify the [diagnostic](../reference/diagnostics/index.md).

### HGT01 — ceiling above the available height {#ceiling}

Raise only the hall ceiling. Its height plus the upper slab now exceeds the storey height.

```muro-part
space /L1/hall hall X2..X3 Y2..Y3 name:Entry-and-stair h:2600
```

```text
✖ two.muro:line 13: /L1/hall collides into the floor above: ceiling height 2600 + L2's slab 500 = 3100 > storey height 2900
```

Lower the ceiling, raise L2's `z` or reduce the slab thickness. See the [void exception](../reference/diagnostics/hgt.md#hgt01) for a ceiling spanning storeys.

### No floor, no ceiling — SUF03 (warning) / SUF01 (error)

Without `slab:` the upper storey has no floor. Omit `h:` as well and the ceiling height is unknown.

```muro-bad
muro 1.5
name Missing pieces
unit mm

grid X 0 3640
grid Y 0 3640
level L1 0 h:2400 slab:400
level L2 2900

space /L1/a room X1..X2 Y1..Y2 name:Downstairs
space /L2/b room X1..X2 Y1..Y2 name:Upstairs
space /out name:Outside outside:1
boundary /L1/a /out edge:S t:150
  door w:900
boundary /L1/a /out edge:E
boundary /L1/a /out edge:N
boundary /L1/a /out edge:W
boundary /L2/b /out
```

```text
⚠ thin.muro:line 8: Level L2 has no slab:, so not one floor is generated on this storey
✖ thin.muro:line 11: The ceiling height of /L2/b cannot be determined (neither the space's h: nor level L2's h: is there)
```

## Stairs, shafts and voids {#connect}

See [a complete example](../../examples/basement/main.muro) with vertical runs. Overlap on adjacent levels supplies no route between them. A [vertical boundary](../reference/muro/stack.md) describes the connection. The upper level’s `slab:` and the space’s properties determine floor geometry.

| Type | Passable | Use |
|---|---|---|
| `stair` | yes (counts 0 doors) | stairs, ramps, escalators |
| `shaft` | no | lift shafts, duct and pipe shafts |
| `void` | no | double-height voids with `void:1` on the upper space |

### Spaces and devices {#devices}

Declare a space on each storey served by the stair or crossed by the shaft. `L1..L3` expands over declared levels in elevation order.

```muro-part
space /L1..L3/st stair X2..X3 Y1..Y2 name:Stair lease.category:common stair:N form:return
space /L1..L3/ev shaft X3..X4 Y1..Y2 name:Lift  lease.category:common lift:1
```

For the return stair above, koyu derives the riser count from the finished rise and riser limit. The enclosure, direction and landing determine the length available for the treads.

| Attribute | Meaning |
|---|---|
| `stair:N/E/S/W` | a stair, and the direction of climb (N=+Y, S=−Y, E=+X, W=−X) |
| `stair:path` | a [named route](../reference/muro/vertical-circulation.md#named-flights-and-landings) with a centre line, width and riser count per flight |
| `ramp:N/E/S/W` | a ramp |
| `escalator:N/E/S/W` | an escalator |
| `lift:1` | a lift (no going) |
| `form:return` / `form:straight` | scissor/return flights, or one straight flight |
| `slope:` | declares the **maximum** gradient; used by validation |

For a [spiral stair](../reference/muro/vertical-circulation.md#variable-width-and-spiral-stairs), use `stair:path` with a curved flight. Omit `form:` on that space.

### Connect consecutive levels {#consecutive}

Use one `boundary` for two storeys.

```muro-part
boundary /L1/hall /L2/hall type:stair
```

For several, write `stack <last path segment> <level range> type:` in the base layer.

```muro-part
stack st L1..L3 type:stair
stack ev L1..L3 type:shaft
```

`stack ev L1..L3 type:shaft` expands to one boundary per consecutive pair.

```muro-part
boundary /L1/ev /L2/ev type:shaft
boundary /L2/ev /L3/ev type:shaft
```

### Inspect runs and routes {#run-checks}

```muro
muro 1.5
name Connecting storeys
unit mm

grid X 0 8400 11200 14000
grid Y 0 5600 8400

level L1 0 h:2800 slab:1400
level L2 4200 h:2800 slab:1400
level L3 8400 h:2800 slab:1400
level R 12600 slab:600

space /out name:Outside outside:1

space /L1..L3/st   stair X2..X3 Y1..Y2 name:Stair lease.category:common stair:N form:return
space /L1..L3/ev   shaft X3..X4 Y1..Y2 name:Lift lease.category:common lift:1
space /L1..L3/hall hall  X2..X4 Y2..Y3 name:Lift-lobby lease.category:common

space /L1/lobby     hall X1..X2 Y1..Y3 name:Entrance lease.category:common
space /L2..L3/office room X1..X2 Y1..Y3 name:Tenancy lease.category:exclusive

boundary /L1..L3/hall /L1..L3/st t:200 spec:RC
  door w:900 name:Stair-fire-door
boundary /L1..L3/hall /L1..L3/ev t:200 spec:RC
boundary /L1..L3/st /L1..L3/ev t:200 spec:RC

boundary /L1/lobby /L1/st t:200 spec:RC
boundary /L1/lobby /L1/hall type:open
boundary /L1/lobby /out edge:W t:200 spec:CW
  door w:1800 name:Front-entrance
boundary /L1/lobby /out edge:N t:200 spec:CW
boundary /L1/lobby /out edge:S t:200 spec:CW

boundary /L2..L3/office /L2..L3/st t:200 spec:RC
boundary /L2..L3/office /L2..L3/hall t:200 spec:RC
  door w:1600 name:Tenancy-entrance
boundary /L2..L3/office /out edge:W t:200 spec:CW
boundary /L2..L3/office /out edge:N t:200 spec:CW
boundary /L2..L3/office /out edge:S t:200 spec:CW

boundary /L1..L3/st /out edge:S t:200 spec:RC
boundary /L1..L3/ev /out edge:S t:200 spec:RC
boundary /L1..L3/ev /out edge:E t:200 spec:RC
boundary /L1..L3/hall /out edge:N t:200 spec:RC
boundary /L1..L3/hall /out edge:E t:200 spec:RC

stack st L1..L3 type:stair
stack ev L1..L3 type:shaft
```

```text
$ npx tsx src/cli.ts check vert.muro
✔ Consistent — 13 spaces / 43 boundaries
  Structural consistency only — architectural validity is what koyu validate says, separately
```

[`runs`](../reference/cli/runs.md) reports the derived riser count and tread.

```text
$ npx tsx src/cli.ts runs vert.muro
L1→L2	lift	Lift	/L1/ev
L1→L2	stair	Stair	rise 4200mm	return	24 risers of 175mm, tread 300mm	going 6600mm	/L1/st
L2→L3	lift	Lift	/L2/ev
L2→L3	stair	Stair	rise 4200mm	return	24 risers of 175mm, tread 300mm	going 6600mm	/L2/st
L3→R	lift	Lift	/L3/ev
L3→R	stair	Stair	rise 4200mm	return	24 risers of 175mm, tread 300mm	going 6600mm	/L3/st
```

The route crosses the tenancy entrance, L3 and L1 fire doors and front entrance. Descending the stairs adds no doors.

```text
$ npx tsx src/cli.ts doors vert.muro /L3/office /out
4 doors — /L3/office → /L3/hall → /L3/st → /L2/st → /L1/st → /L1/hall → /L1/lobby → /out
```

A continuous lift shaft offers no route.

```text
$ npx tsx src/cli.ts doors vert.muro /L1/ev /L2/ev
Cannot reach /L2/ev from /L1/ev
```

### Write a void

Set `void:1` on the upper space and connect it to the lower space with `type:void`.

```muro-part
space /L2/void X2..X3 Y1..Y2 name:Over-the-living-room void:1

boundary /L1/ldk /L2/void type:void
```

[`stats`](../reference/cli/stats.md) excludes its floor area.

```text
L2
  /L2/bed	Main-bedroom	bedroom	26.50 m2
  /L2/hall	Upper-hall	hall	13.25 m2
  /L2/void	Over-the-living-room	void (not counted as floor area)
  Subtotal 39.75 m2
```

The `↕ void` relation in [`graph`](../reference/cli/graph.md) is impassable.

```text
/L2/void (Over-the-living-room)
  ↕ void → /L1/ldk
  | wall → /out
  | wall → /L2/bed
  | wall → /L2/hall
```

```text
$ npx tsx src/cli.ts doors two.muro /L1/ldk /L2/void
Cannot reach /L2/void from /L1/ldk
```

### Disconnected or cramped stairs {#stair-checks}

Remove both `stack` lines from `vert.muro` and save as `vert-nostack.muro`. The stair geometry remains, with no route between storeys. Run [`koyu validate vert-nostack.muro --profile koyu.profile.schematic-screen --as-of 2026-08-03`](../reference/cli/validate.md). The excerpt shows the `run.disconnected` findings.

```text
⚠ [koyu.schematic.run.disconnected] vert-nostack.muro:line 15: /L1/st has a vertical-circulation form but no vertical boundary connecting the levels (write stack or boundary type:stair — the form exists, but the graph cannot pass)
⚠ [koyu.schematic.run.disconnected] vert-nostack.muro:line 15: /L2/st has a vertical-circulation form but no vertical boundary connecting the levels (write stack or boundary type:stair — the form exists, but the graph cannot pass)
⚠ [koyu.schematic.run.disconnected] vert-nostack.muro:line 15: /L3/st has a vertical-circulation form but no vertical boundary connecting the levels (write stack or boundary type:stair — the form exists, but the graph cannot pass)
```

In `vert.muro` change the Y grid to `grid Y 0 4000 6800` and save as `vert-cramped.muro`. Shortening the enclosure from 5600 to 4000 mm leaves less going for the same risers. The excerpts show the first two runs and the first `stair.proportion` finding from the same profile.

```text
$ npx tsx src/cli.ts runs vert-cramped.muro
L1→L2	lift	Lift	/L1/ev
L1→L2	stair	Stair	rise 4200mm	return	24 risers of 175mm, tread 164mm	going 3600mm	/L1/st
```

```text
⚠ [koyu.schematic.stair.proportion] vert-cramped.muro:line 15: Cramped step: /L1/st — derived tread 164mm, 2×riser+tread 514mm (wants tread ≥ 240mm and pace 550–700mm; deepen the shaft along travel, fold it with form:return, or raise riser:)
```

[Compare six enclosure depths](choose-dimensions.md) to see the effect on tread depth. If [`doors` finds no route](find-unreachable.md), check for a `shaft` or `void` where passage requires `stair`.

## Repeat a typical floor {#repeat}

The ranges for levels, paths and vertical boundaries are independent. See [a complete example](../../examples/mansion.muro).

| What | The write-once form | What it expands to |
|---|---|---|
| Levels | `level L2..L6 4200 pitch:4200 …` | five declarations, L2 through L6 |
| Spaces and boundaries | a path whose head is `/L2..L6/…` | the space or boundary on each level |
| Vertical boundaries | `stack core L1..L6 type:stair` | one per consecutive pair of levels |

### 1. Declare the levels as a range

For `<prefix><number>..<prefix><number>` the elevation at index k is `z + pitch × k`.

```muro-part
level L1 0 h:2800 slab:1400
level L2..L6 4200 pitch:4200 h:2800 slab:1400
level R 25200 slab:600
```

`pitch:` is required for a range and forbidden on a single [level](../reference/muro/level.md).

```text
✖ nopitch.muro:line 9: A level range requires pitch: (the storey height in mm): L2..L6
✖ single.muro:line 8: pitch is available only on a level range declaration (L?..L?)
✖ desc.muro:line 9: Cannot read the level range: L6..L2
```

Every expanded level receives the same `h:` and `slab:`.

### 2. Span the head of the path

A space, zone or boundary path with first segment `L2..L6` expands over declared levels in ascending z order, including intermediate levels with other prefixes. Span either end of a boundary or both for a same-storey pair on each level.

```muro-part
space /L2..L6/office room  X1..X2 Y1..Y2 name:Tenancy lease.category:exclusive daylight:1
space /L2..L6/core   stair X2..X3 Y1..Y2 name:Stair lease.category:common stair:N form:return

boundary /L2..L6/office /L2..L6/core t:200 spec:RC
  door w:900 name:Stair-door
```

Split ranges to omit storeys. In `examples/tower/typical.muro` the dwellings span `/L3..L10/`, balconies `/L4..L10/` and core `/L3..L11/`. L3 has a roof terrace over the podium.

Use `stack` for the [vertical boundaries](#connect).

```muro-part
stack core L1..L6 type:stair
```

### 3. Override an exceptional floor {#overrides}

[Import the exception](split-into-layers.md) after the typical floor. A later layer is stronger. Its `over` replaces an existing value and fails if the target has yet to be composed.

```muro-part
# L6.muro — the top floor becomes the staff canteen
over /L6/office h:3200 lease.category:common name:Staff-canteen
over level L6 h:3200 slab:1000
```

### Verify the expansion {#expansion}

Save the [L6 override](#overrides) and these three files in the same directory.

```muro-part
# main.muro
muro 1.5
name Office with a typical floor
unit mm

grid X 0 8400 16800
grid Y 0 8400

level L1 0 h:2800 slab:1400
level L2..L6 4200 pitch:4200 h:2800 slab:1400
level R 25200 slab:600

import ./L1.muro
import ./typical.muro
import ./L6.muro

stack core L1..L6 type:stair
```

```muro-part
# L1.muro
space /out outside:1
space /L1/lobby hall X1..X2 Y1..Y2 name:Entrance lease.category:common
space /L1/core stair X2..X3 Y1..Y2 name:Stair lease.category:common stair:N form:return

boundary /L1/lobby /L1/core t:200 spec:RC
  door w:900 name:Stair-door
boundary /L1/lobby /out edge:S t:200 spec:CW
  door w:1800 name:Front-entrance
boundary /L1/lobby /out edge:W t:200 spec:CW
boundary /L1/lobby /out edge:N t:200 spec:CW
boundary /L1/core /out edge:E t:200 spec:RC
boundary /L1/core /out edge:N t:200 spec:RC
boundary /L1/core /out edge:S t:200 spec:RC
```

```muro-part
# typical.muro
space /L2..L6/office room  X1..X2 Y1..Y2 name:Tenancy lease.category:exclusive daylight:1
space /L2..L6/core   stair X2..X3 Y1..Y2 name:Stair lease.category:common stair:N form:return

boundary /L2..L6/office /L2..L6/core t:200 spec:RC
  door w:900 name:Stair-door
boundary /L2..L6/office /out edge:S t:200 spec:CW
  window w:8000 h:2600 name:CW
boundary /L2..L6/office /out edge:W t:200 spec:CW
boundary /L2..L6/office /out edge:N t:200 spec:CW
boundary /L2..L6/core /out edge:E t:200 spec:RC
boundary /L2..L6/core /out edge:N t:200 spec:RC
boundary /L2..L6/core /out edge:S t:200 spec:RC
```

```text
$ npx tsx src/cli.ts check main.muro
✔ Consistent — 13 spaces / 47 boundaries
  Structural consistency only — architectural validity is what koyu validate says, separately
```

The result has 13 spaces and 47 boundaries. [`levels`](../reference/cli/levels.md) shows the replacement ceiling and slab on L6.

```text
$ npx tsx src/cli.ts levels main.muro
R	z:25200	slab:600
L6	z:21000	h:3200	slab:1000
  ↑ storey height 4200 = ceiling 3200 + slab 600 + 400 left over
L5	z:16800	h:2800	slab:1400
  ↑ storey height 4200 = ceiling 2800 + slab 1000 + 400 left over
L4	z:12600	h:2800	slab:1400
  ↑ storey height 4200 = ceiling 2800 + slab 1400
L3	z:8400	h:2800	slab:1400
  ↑ storey height 4200 = ceiling 2800 + slab 1400
L2	z:4200	h:2800	slab:1400
  ↑ storey height 4200 = ceiling 2800 + slab 1400
L1	z:0	h:2800	slab:1400
  ↑ storey height 4200 = ceiling 2800 + slab 1400
Per-space ceiling height: /L6/office h:3200
```

[`stats`](../reference/cli/stats.md) shows the L6 name and lease category (L1–L5 omitted).

```text
$ npx tsx src/cli.ts stats main.muro --by lease.category
L6
  /L6/office	Staff-canteen	room	70.56 m2
  /L6/core	Stair	stair	70.56 m2
  Subtotal 141.12 m2
Total 846.72 m2 (indoor floor area)
  hall: 70.56 m2
  stair: 423.36 m2
  room: 352.80 m2
By lease.category: common 564.48 m2 (66.7%) / exclusive 282.24 m2 (33.3%)
```

[`layers --attrs`](../reference/cli/layers.md) identifies the source of each value. The excerpt omits directory prefixes and shows the overrides.

```text
$ npx tsx src/cli.ts layers main.muro --attrs
Layers (weakest first — later layers are stronger):
  0	main.muro
  1	L1.muro
  2	typical.muro
  3	L6.muro

Attribute provenance:
  level:L6:h	← 3 L6.muro
  level:L6:slab	← 3 L6.muro
  space:/L6/office:h	← 3 L6.muro
  space:/L6/office:lease.category	← 3 L6.muro
  space:/L6/office:name	← 3 L6.muro
```

Descending five storeys adds no doors.

```text
$ npx tsx src/cli.ts doors main.muro /L6/office /out
3 doors — /L6/office → /L6/core → /L5/core → /L4/core → /L3/core → /L2/core → /L1/core → /L1/lobby → /out
```

Ranges must ascend. `L6..L2` is invalid.

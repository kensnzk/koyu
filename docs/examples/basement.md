---
title: basement — the minimal example of vertical circulation
mode: reference
---

# basement — the minimal example of vertical circulation

Run the queries on the [complete building entry](../../examples/basement/main.muro).

The basement model connects two underground storeys, parking, a scissor ramp, a stair, a lift and an exit to grade. See [model sizes](index.md#scale).

![basement B1](../img/basement-B1.svg)

## Source excerpts {#source}

`level B2 -7400 … underground:1` marks a basement explicitly. Negative elevation alone does not. [`column 800 B2..L1`](../reference/muro/column.md) places a grid array.

```muro-part
level B2 -7400 h:2600 slab:800 underground:1
level B1 -3700 h:2600 slab:800 underground:1
level L1 0 h:4000 slab:900
level R 4900 slab:500

column 800 B2..L1
```

`/B2..B1/` repeats the layout. Ramp and stair spaces contribute area and routes. The first ramp flight rises east (`ramp:E`) and the first stair flight north (`stair:N`). Both use `form:return`. The lift uses `lift:1`.

```muro-part
space /B2..B1/park parking X1..X3 Y1..Y3 name:駐車場
space /B2..B1/ramp ramp X3..X5 Y1..Y2 name:車路 ramp:E form:return slope:6
space /B2..B1/st stair X3..X3+2600 Y2..Y2+5400 name:避難階段 lease.category:common stair:N form:return
space /B2..B1/ev shaft X3+2600..X3+5200 Y2..Y2+5400 name:EV lease.category:common lift:1
```

Both passable runs use `type:stair`. Finished rise, enclosure and direction determine the stair division. A [spiral stair](../reference/muro/vertical-circulation.md#variable-width-and-spiral-stairs) uses `stair:path` with an explicit count. Validation compares the ramp gradient with `slope:`.

```muro-part
stack ramp B2..L1 type:stair
stack st B2..L1 type:stair
stack ev B2..L1 type:shaft
```

`spec` describes the retaining wall.

```muro-part
boundary /B2..B1/park /out edge:W t:500 spec:RC土圧壁
boundary /B2..B1/park /out edge:S t:500 spec:RC土圧壁
boundary /B2..B1/ramp /out edge:E t:500 spec:RC土圧壁
```

The vehicle shutter uses `door` with its own dimensions and asset.

```muro-part
asset VG1 door w:6000 h:3000 style:rolling-shutter name:Vehicle-shutter
boundary /L1/ramp /road edge:E t:200 spec:RC
  door VG1 name:Vehicle-entrance
```

## Stair dimensions and ramp slope {#stair-dimensions-and-ramp-slope}

[`runs`](../reference/cli/runs.md) derives the riser count, tread depth and actual ramp slope.

```sh
npx tsx src/cli.ts runs examples/basement/main.muro
```

```text
B2→B1	lift	EV	/B2/ev
B2→B1	ramp	車路	rise 3700mm	return	slope 1/7.2	going 26800mm	/B2/ramp
B2→B1	stair	避難階段	rise 3700mm	return	21 risers of 176mm, tread 300mm	going 6000mm	/B2/st
B1→L1	lift	EV	/B1/ev
B1→L1	ramp	車路	rise 3700mm	return	slope 1/7.2	going 26800mm	/B1/ramp
B1→L1	stair	避難階段	rise 3700mm	return	21 risers of 176mm, tread 300mm	going 6000mm	/B1/st
L1→R	lift	EV	/L1/ev
```

The 3700 mm rise and the default 180 mm riser limit give 21 risers of about 176 mm each. The ramp spans 18,000 mm from X3 to X5 and 7000 mm from Y1 to Y2. Its two flights have a combined going of 26,800 mm, giving a slope of about 1/7.2.

`slope:6` declares "do not make this steeper than 1/6". The derived 1/7.2 is shallower, so [`validate`](../reference/cli/validate.md) says nothing.

## Route out of the car park {#route-out-of-the-car-park}

```sh
npx tsx src/cli.ts doors examples/basement/main.muro /B2/park /out
```

```text
2 doors — /B2/park → /B2/ramp → /B1/ramp → /L1/ramp → /L1/st → /out
```

That is the route for a **person** — it goes `/L1/ramp → /L1/st → /out`, out through the stair door. The opening wide enough for a vehicle (the ramp shutter) opens onto `/road`, and is reached separately. Write it so that cars cannot get out and validation catches it as `koyu.schematic.access.parking`.

## Storey clearance {#storey-clearance}

```sh
npx tsx src/cli.ts levels examples/basement/main.muro
```

```text
R	z:4900	slab:500
L1	z:0	h:4000	slab:900
  ↑ storey height 4900 = ceiling 4000 + slab 500 + 400 left over
B1	z:-3700	h:2600	slab:800
  ↑ storey height 3700 = ceiling 2600 + slab 900 + 200 left over
B2	z:-7400	h:2600	slab:800
  ↑ storey height 3700 = ceiling 2600 + slab 800 + 300 left over
```

`left over` is the plenum after subtracting the ceiling height and upper slab from the storey height. A collision triggers an error.

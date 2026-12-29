---
title: Your first .muro — from one room to a two-storey house
mode: tutorial
---

# Your first .muro — from one room to a two-storey house

Build a two-storey house, draw each level and check the route from
the bedroom to the outside. Then measure window area. The examples
use `✔` for success, `⚠` for warnings and `✖` for errors.

For a coordinated set of sheets, see the [joined library](../examples/joined-library.md).

## Getting ready

Use Node.js 22 or later and a repository clone. For npm and other options see [Installing koyu](install.md).

```sh
git clone https://github.com/kensnzk/koyu.git
cd koyu
npm install
mkdir -p out
```

Run commands from the repository root. Edit `out/house.muro` in `out/`, which is listed in `.gitignore`. Compare each stage with `examples/steps/01-one-room.muro` through `06-finished.muro`.

## Stage 1 — one room

Create `out/house.muro`.

```muro-warn
grid X 0 3600 5400
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/ldk ldk X1..X2 Y1..Y2
```

- The two [grids](../reference/muro/grid.md) name the X positions `X1`, `X2`, `X3` from left to right and the Y positions `Y1`, `Y2`.
- The [level](../reference/muro/level.md) sets the floor elevation to 0 mm, ceiling height to 2400 mm and floor thickness to 150 mm.
- The [space](../reference/muro/space.md) has path `/L1/ldk`, type `ldk` and a rectangular region between the named grid lines. The path places it on L1. Without a version line the file uses muro 1.1, where the type is optional.

Declare grids and levels before use. A boundary can refer to a space declared later. Check the file.

```sh
npx tsx src/cli.ts check out/house.muro
```

```text
⚠ out/house.muro:line 4: A default wall was derived where /L1/ldk faces the outside: S 3600mm / E 4000mm / N 3600mm / W 4000mm (15200mm over 4 runs) — write a boundary to say which outside it faces
✔ Consistent — 1 space / 1 boundary (1 warning)
  Structural consistency only — architectural validity is what koyu validate says, separately
```

The four exterior walls belong to one default boundary. The warning identifies the missing outside declaration. Leave it until stage 4.

```sh
npx tsx src/cli.ts plan out/house.muro
```

```text
Generated the plan: out/house-L1.svg
```

Open `out/house-L1.svg` in a browser.

![Plan of a single room: grid lines X1 X2 Y1 Y2, and the room closed by four walls](../img/start-01-one-room.svg)

`check` tests consistency. Even an empty file passes with `✔ Consistent — 0 spaces / 0 boundaries`. In stage 5 you will test access separately.

## Stage 2 — the shared wall {#stage-2}

Add the hall and check again.

```muro-warn
grid X 0 3600 5400
grid Y 0 4000
level L1 0 h:2400 slab:150
space /L1/ldk ldk X1..X2 Y1..Y2
space /L1/hall hall X2..X3 Y1..Y2
```

```sh
npx tsx src/cli.ts check out/house.muro
```

```text
⚠ out/house.muro:line 4: A default wall was derived where /L1/ldk faces the outside: S 3600mm / N 3600mm / W 4000mm (11200mm over 3 runs) — write a boundary to say which outside it faces
⚠ out/house.muro:line 5: A default wall was derived where /L1/hall faces the outside: S 1800mm / E 4000mm / N 1800mm (7600mm over 3 runs) — write a boundary to say which outside it faces
✔ Consistent — 2 spaces / 3 boundaries (2 warnings)
  Structural consistency only — architectural validity is what koyu validate says, separately
```

The count rises from one to three boundaries. Each room faces the outside and they share a wall along X2. Redraw the plan.

```sh
npx tsx src/cli.ts plan out/house.muro
```

![Plan of two rooms, with a black band standing on grid line X2, dividing ldk from hall](../img/start-02-two-rooms.svg)

Find the new wall in the SVG.

```text
<path d="M 261.5 281.5 L 261.5 86.5 L 266.5 86.5 L 266.5 281.5 Z" fill="#101619"/>
```

In building mode, a shared edge [defaults to a wall](../reference/muro/defaults.md) and a floor needs a slab thickness. In [spatial mode](../reference/muro/mode.md), undeclared contacts stay unresolved. See [wall centrelines](../reference/form/boundaries.md).

## Stage 3 — a door

Declare the [boundary](../reference/muro/boundary.md) between the two paths. The shared edge locates the wall. Set its thickness with `t:120` and indent a [door](../reference/muro/door.md) under it. Here `w:` gives the door width. An asset or detail can also supply it.

```muro-warn
grid X 0 3600 5400
grid Y 0 4000
level L1 0 h:2400 slab:150

space /L1/ldk ldk X1..X2 Y1..Y2
space /L1/hall hall X2..X3 Y1..Y2

boundary /L1/ldk /L1/hall t:120
  door w:800 h:2000
```

Check the file and redraw.

```sh
npx tsx src/cli.ts check out/house.muro
npx tsx src/cli.ts plan out/house.muro
```

```text
⚠ out/house.muro:line 5: A default wall was derived where /L1/ldk faces the outside: S 3600mm / N 3600mm / W 4000mm (11200mm over 3 runs) — write a boundary to say which outside it faces
⚠ out/house.muro:line 6: A default wall was derived where /L1/hall faces the outside: S 1800mm / E 4000mm / N 1800mm (7600mm over 3 runs) — write a boundary to say which outside it faces
✔ Consistent — 2 spaces / 3 boundaries (2 warnings)
  Structural consistency only — architectural validity is what koyu validate says, separately
Generated the plan: out/house-L1.svg
```

The declaration replaces a default wall, so the count stays at three. Both exterior warnings remain.

![Plan of two rooms; an opening in the middle of the wall, with a swing door drawn as a quarter-circle arc](../img/start-03-door.svg)

Check the route through the door.

```sh
npx tsx src/cli.ts doors out/house.muro /L1/ldk /L1/hall
```

```text
1 door — /L1/ldk → /L1/hall
```

To change the position of the door, see [opening positions](../reference/muro/positions.md).

## Stage 4 — the outside

Add `space /out outside:1` without a region. Declare its boundaries with both rooms, then add the window and front door.

```muro-bad
grid X 0 3600 5400
grid Y 0 4000
level L1 0 h:2400 slab:150

space /L1/ldk ldk X1..X2 Y1..Y2
space /L1/hall hall X2..X3 Y1..Y2
space /out outside:1

boundary /L1/ldk /L1/hall t:120
  door w:800 h:2000

boundary /L1/ldk /out t:150
  window w:2400 h:1800
boundary /L1/hall /out t:150
  door w:900 h:2000
```

Check the file before choosing the sides for the openings.

```sh
npx tsx src/cli.ts check out/house.muro
```

```text
✖ …/out/house.muro:line 13: There is more than one boundary segment; pick an edge with edge:N/E/S/W (/L1/ldk | /out)
✖ …/out/house.muro:line 15: There is more than one boundary segment; pick an edge with edge:N/E/S/W (/L1/hall | /out)
```

[OPN05](../reference/diagnostics/opn.md#opn05) reports several candidate segments. Here `…` shortens the absolute path. The exterior boundary follows the perimeter except where other rooms touch it. For `/L1/ldk` that leaves north, south and west.

Select the [edge](../reference/muro/orientation.md) from the first space on the boundary that has a region.

| Symbol | Direction | On the drawing |
|---|---|---|
| `N` | +Y | up |
| `S` | -Y | down |
| `E` | +X | right |
| `W` | -X | left |

Add `edge:S` to the [window](../reference/muro/window.md) and front door on lines 13 and 15. Add `daylight:1` to `ldk` on line 5.

```muro
grid X 0 3600 5400
grid Y 0 4000
level L1 0 h:2400 slab:150

space /L1/ldk ldk X1..X2 Y1..Y2 daylight:1
space /L1/hall hall X2..X3 Y1..Y2
space /out outside:1

boundary /L1/ldk /L1/hall t:120
  door w:800 h:2000

boundary /L1/ldk /out t:150
  window w:2400 h:1800 edge:S
boundary /L1/hall /out t:150
  door w:900 h:2000 edge:S
```

```sh
npx tsx src/cli.ts check out/house.muro
npx tsx src/cli.ts plan out/house.muro
```

```text
✔ Consistent — 3 spaces / 3 boundaries
  Structural consistency only — architectural validity is what koyu validate says, separately
Generated the plan: out/house-L1.svg
```

![Plan with an envelope: the whole perimeter is enclosed by black bands, and the south face carries a window centreline and a swinging front door](../img/start-04-exterior.svg)

Both warnings disappear because every exterior segment now faces `/out`. The plan shows ten wall sections. The internal door splits the shared wall into two. The two openings split six exterior edges into eight sections, each 150 mm thick.

Measure the window area.

```sh
npx tsx src/cli.ts light out/house.muro
```

```text
  /L1/ldk	ldk	window 4.32 m2 / floor 14.40 m2 = 1/3.3
1 room in daylight scope — these are numbers, not a verdict (koyu validate applies the rule)
```

Only `ldk` has `daylight:1`. Renaming the type `hall` to `room` has no effect. Adding `daylight:1` to the hall includes it. Likewise, `outside:1` and `void:1` set those roles explicitly. See the [daylight rules](../reference/validate/daylight.md) for assessment.

## Stage 5 — access to the second storey {#stage-5}

Add L2 at 2800 mm with a 400 mm floor slab, two upstairs rooms and their exterior boundaries. Paths starting with `/L2/` place the rooms on L2.

```muro
grid X 0 3600 5400
grid Y 0 4000
level L1 0 h:2400 slab:150
level L2 2800 h:2400 slab:400

space /L1/ldk ldk X1..X2 Y1..Y2 daylight:1
space /L1/hall hall X2..X3 Y1..Y2
space /L2/bed bedroom X1..X2 Y1..Y2 daylight:1
space /L2/hall hall X2..X3 Y1..Y2
space /out outside:1

boundary /L1/ldk /L1/hall t:120
  door w:800 h:2000

boundary /L1/ldk /out t:150
  window w:2400 h:1800 edge:S
boundary /L1/hall /out t:150
  door w:900 h:2000 edge:S

boundary /L1/hall /L2/hall type:stair

boundary /L2/bed /out t:150
  window w:1800 h:1200 edge:S
boundary /L2/hall /out t:150
```

Here `slab:400` supplies the upper floor thickness. The `type:stair` boundary connects the halls for passage. A `shaft` connects without passage. A `type:void` boundary identifies a vertical connection without passage. Mark the upper space `void:1` to omit its floor. See [vertical circulation](../reference/muro/vertical-circulation.md).

```sh
npx tsx src/cli.ts check out/house.muro
```

```text
✔ Consistent — 5 spaces / 7 boundaries
  Structural consistency only — architectural validity is what koyu validate says, separately
```

Read the storey heights with [`levels`](../reference/cli/levels.md).

```sh
npx tsx src/cli.ts levels out/house.muro
```

```text
L2	z:2800	h:2400	slab:400
L1	z:0	h:2400	slab:150
  ↑ storey height 2800 = ceiling 2400 + slab 400
```

The ceiling height plus the slab above fits exactly (2400 + 400 = 2800 mm). Exceeding the storey height would give an error here. Select L2 with `-l`.

```sh
npx tsx src/cli.ts plan out/house.muro -l L2
```

```text
Generated the plan: out/house-L2.svg
```

![Upstairs plan: the bedroom and the stair hall separated by a wall, the perimeter enclosed by black bands, a window on the bedroom's south face](../img/start-05-L2-sealed.svg)

Use [`doors`](../reference/cli/doors.md) to check the route from the bedroom to the outside.

```sh
npx tsx src/cli.ts doors out/house.muro /L2/bed /out
```

```text
Cannot reach /out from /L2/bed
```

The default wall between `/L2/bed` and `/L2/hall` blocks access. Add a boundary and door after `boundary /L1/hall /L2/hall type:stair`.

```muro
grid X 0 3600 5400
grid Y 0 4000
level L1 0 h:2400 slab:150
level L2 2800 h:2400 slab:400

space /L1/ldk ldk X1..X2 Y1..Y2 daylight:1
space /L1/hall hall X2..X3 Y1..Y2
space /L2/bed bedroom X1..X2 Y1..Y2 daylight:1
space /L2/hall hall X2..X3 Y1..Y2
space /out outside:1

boundary /L1/ldk /L1/hall t:120
  door w:800 h:2000

boundary /L1/ldk /out t:150
  window w:2400 h:1800 edge:S
boundary /L1/hall /out t:150
  door w:900 h:2000 edge:S

boundary /L1/hall /L2/hall type:stair

boundary /L2/bed /L2/hall t:120
  door w:800 h:2000

boundary /L2/bed /out t:150
  window w:1800 h:1200 edge:S
boundary /L2/hall /out t:150
```

```sh
npx tsx src/cli.ts check out/house.muro
npx tsx src/cli.ts doors out/house.muro /L2/bed /out
```

```text
✔ Consistent — 5 spaces / 7 boundaries
  Structural consistency only — architectural validity is what koyu validate says, separately
2 doors — /L2/bed → /L2/hall → /L1/hall → /out
```

The route now crosses two doors. The stair adds none. Both versions pass `check` with seven boundaries because the declared wall replaces a default one.

```sh
npx tsx src/cli.ts plan out/house.muro -l L2
```

![Upstairs plan: an opening in the wall between the bedroom and the stair hall, with the swing arc of a door](../img/start-05-L2.svg)

[Structural consistency](../why/green-is-not-a-building.md) leaves access, window area and the envelope to separate checks. Inspect the drawing and run `doors` and `light` after the final edit.

## Stage 6 — finishing

Add names, finishes and a [version line](../reference/muro/version.md). Use the newest supported version for new files.

```muro
muro 2.1.0
name 小さな家

grid X 0 3600 5400
grid Y 0 4000
level L1 0 h:2400 slab:150
level L2 2800 h:2400 slab:400

space /L1/ldk ldk X1..X2 Y1..Y2 name:LDK floor:オーク daylight:1
space /L1/hall hall X2..X3 Y1..Y2 name:玄関ホール floor:タイル
space /L2/bed bedroom X1..X2 Y1..Y2 name:寝室 floor:オーク daylight:1
space /L2/hall hall X2..X3 Y1..Y2 name:階段ホール
space /out name:外部 outside:1

boundary /L1/ldk /L1/hall t:120 spec:PW1
  door w:800 h:2000 name:LDK扉

boundary /L1/ldk /out t:150 spec:EW1
  window w:2400 h:1800 edge:S name:掃き出し窓
boundary /L1/hall /out t:150 spec:EW1
  door w:900 h:2000 edge:S name:玄関

boundary /L1/hall /L2/hall type:stair

boundary /L2/bed /L2/hall t:120 spec:PW1
  door w:800 h:2000

boundary /L2/bed /out t:150 spec:EW1
  window w:1800 h:1200 edge:S
boundary /L2/hall /out t:150 spec:EW1
```

- `name` supplies the building title on drawings. You can also name spaces, boundaries and openings.
- `floor:` and `spec:` carry labels such as RC, LGS and EW1 without interpretation. Use a namespace like `acme.sensor` for keys outside the [attribute list](../reference/muro/attributes.md).
- `unit mm` is optional. Model dimensions use millimetres. Survey coordinates in [`origin`](../reference/muro/origin.md) use metres.

Check the file and measure areas to wall centrelines.

```sh
npx tsx src/cli.ts check out/house.muro
npx tsx src/cli.ts stats out/house.muro
```

```text
✔ Consistent — 5 spaces / 7 boundaries
  Structural consistency only — architectural validity is what koyu validate says, separately
L1
  /L1/ldk	LDK	ldk	14.40 m2
  /L1/hall	玄関ホール	hall	7.20 m2
  Subtotal 21.60 m2
L2
  /L2/bed	寝室	bedroom	14.40 m2
  /L2/hall	階段ホール	hall	7.20 m2
  Subtotal 21.60 m2
Total 43.20 m2 (indoor floor area)
  ldk: 14.40 m2
  hall: 14.40 m2
  bedroom: 14.40 m2
```

Draw both floors.

```sh
npx tsx src/cli.ts plan out/house.muro -l L1
npx tsx src/cli.ts plan out/house.muro -l L2
```

![Ground floor plan: the LDK and the entrance hall, with a full-height window and the front door on the south face](../img/start-06-L1.svg)

![Upstairs plan: the bedroom and the stair hall, with a door between them](../img/start-06-L2.svg)

Confirm the bedroom route and window measurements.

```sh
npx tsx src/cli.ts doors out/house.muro /L2/bed /out
npx tsx src/cli.ts light out/house.muro
```

```text
2 doors — /L2/bed → /L2/hall → /L1/hall → /out
  /L1/ldk	LDK	window 4.32 m2 / floor 14.40 m2 = 1/3.3
  /L2/bed	寝室	window 2.16 m2 / floor 14.40 m2 = 1/6.7
2 rooms in daylight scope — these are numbers, not a verdict (koyu validate applies the rule)
```

## Next steps {#next-steps}

The house uses `grid`, `level`, `space`, `boundary`, `door` and `window`. The [notation reference](../reference/muro/index.md) also covers `zone`, `asset`, `import`, `stack`, `band`, `polygon`, `column`, `over` and `drop`.

| Goal | Continue with |
|---|---|
| Change the building | [Add or connect storeys](../howto/add-a-storey.md) · [Subdivide a unit](../howto/subdivide-a-unit.md) · [Revise sheets](../examples/joined-library.md#revise-one-shared-point) · [All procedures](../howto/index.md) |
| Understand the result | [Spaces and boundaries](../why/index.md) · [Stage 5 and access](../why/green-is-not-a-building.md) |
| Locate errors | [Read `check --json`](../reference/diagnostics/reading.md) · [Find a code](../reference/diagnostics/index.md) |
| Assess access, stairs, ramps, obstructions and site conditions | [Validation profiles](../reference/validate/index.md) · [Scope](../reference/scope.md) · [Compatibility](../reference/stability.md) |
| Inspect output | [CLI](../reference/cli/index.md) for `graph`, `stats`, `site`, `runs`, `layers`, `diff` and `axo` |
| Use TypeScript | [First program](first-program.md) · [Functions](../reference/api/functions.md) |
| Edit with an agent | [Install MCP](../howto/install-mcp.md) · [Editing loop](../howto/agent-loop.md). Commit first. `write_layer` replaces the whole file without undo. |

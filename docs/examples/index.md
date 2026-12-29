---
title: "Building examples by scale and feature"
mode: reference
---

# Building examples by scale and feature

Compare buildings [by size](#scale) or find a [source example by feature](#features). Run the commands from the repository root. [Two rooms](two-rooms.md) introduces boundaries and openings. Continue with [office](office.md) and [house](house.md) or the [two-storey tutorial](../start/index.md). [examples/steps/](../../examples/steps/) contains all six tutorial stages.

## Grids, details and sheets

Use the [joined library](joined-library.md) to follow a wall from its
allocation through the section, the opening register and a revision.

The [underground museum](https://github.com/kensnzk/koyu/tree/main/examples/underground-museum)
connects three basement levels around a rectangular court with an elliptical roof opening. Its README
pairs selected drawings with source excerpts, from the two grids to the
section through a window sill. The standalone sheet in `sash/drawings.muro`
and the building cuts in `cuts.muro` use the same two [profiles](../reference/muro/detail.md#standalone-parts).
The installed package includes the same
files under `examples/underground-museum/`.

## Scale

| Example | Source | Levels | Spaces | Boundaries | Interior floor area | Semi-outdoor |
|---|---|---:|---:|---:|---:|---:|
| [two-rooms](two-rooms.md) | 26 lines / 1 file | 1 | 3 | 3 | 32.40 m² | — |
| [office](office.md) | 110 lines / 1 file | 3 | 17 | 43 | 419.84 m² | — |
| [house](house.md) | 89 lines / 1 file (composed version 102 lines / 5 files) | 3 | 13 | 31 | 92.75 m² | 73.24 m² |
| [basement](basement.md) | 86 lines / 1 file | 4 | 15 | 49 | 1,242.08 m² | — |
| [mansion](mansion.md) | 192 lines / 1 file | 11 | 122 | 332 | 2,366.40 m² | 162.16 m² |
| [tower](tower.md) | 462 lines / 9 files | 12 | 178 | 543 | 4,785.92 m² | 941.16 m² |
| [underground museum](https://github.com/kensnzk/koyu/tree/main/examples/underground-museum) | 1,130 lines / 13 building files | 4 | 119 | 324 | 21,036.26 m² | 1,310.40 m² |
| [complex](complex.md) | 642 lines / 10 files | 22 | 425 | 1,364 | 31,606.24 m² | — |
| [twin](twin.md) | 1,219 lines / 11 files | 39 | 1,808 | 5,973 | 141,448.56 m² | 6,534.08 m² |

Source counts include the entry and its imported building files, including comments and blank lines. Use `koyu check` for space and boundary counts, `koyu stats` for floor areas and `koyu levels` for declared levels.

```sh
npx tsx src/cli.ts check examples/twin/main.muro
```

```text
✔ Consistent — 1808 spaces / 5973 boundaries
  Structural consistency only — architectural validity is what koyu validate says, separately
```

From tower to complex, indoor floor area increases about 6.6 times while source line count increases about 1.4 times. Level spans (`/B2..L19/`), [bands](../reference/muro/band.md) and [`stack`](../reference/muro/stack.md) let storeys share declarations. See the [source and JSON measurements](vs-ifc.md#it-still-fits-an-order-of-magnitude-up).

## Running them

This command checks the bundled buildings together.

```sh
npm run check:examples
```

For one building, check first, then put questions to it.

```sh
npx tsx src/cli.ts check  examples/office.muro
npx tsx src/cli.ts stats  examples/office.muro
npx tsx src/cli.ts doors  examples/office.muro /L2/office /out
npx tsx src/cli.ts plan   examples/office.muro -l L2 -o out/office-L2.svg
```

`check` tests the consistency of the building data. Use [`koyu validate`](../reference/cli/validate.md) to assess the architectural rules that apply to the model.

## Examples by feature {#features}

The tables locate each construct in the bundled buildings. For accepted syntax and defaults see the [notation reference](../reference/muro/index.md).

### Dividing a plan

| Task | Notation | Example |
|---|---|---|
| Place rooms | `space <path> <type> X1..X2 Y1..Y2` | `examples/two-rooms.muro` |
| An L-shaped or notched room | Join regions with `+` | `/home/ldk` in `examples/house.muro` |
| A wall between rooms | `boundary` (closed by default in building mode) | `examples/two-rooms.muro` |
| Hang a door or a window | `door` / `window` indented under a boundary | `examples/two-rooms.muro` |
| Position an opening | `at:0.75` (a ratio) or `from-start:2340` (a distance to the nearer jamb in mm) | `examples/office.muro` / `examples/house/L1.muro` |
| Pick a side for an opening onto the outside | `edge:N` / `edge:E` / `edge:S` / `edge:W` | `examples/two-rooms.muro` |
| Divide by dimension and order rather than position | [`band`](../reference/muro/band.md) plus indented `space` lines | `examples/tower/typical.muro` / `examples/complex/hotel.muro` |
| Cut on a diagonal | [`line`](../reference/muro/line.md) indented under a boundary | `examples/complex/L1.muro` |
| Change a floor finish without dividing the room | [`area`](../reference/muro/area.md) indented under a space | `/L1/hall` in `examples/office.muro` |
| Change the material of part of one wall | [`seg`](../reference/muro/boundary.md#seg) indented under a boundary | `examples/office.muro` |
| Keep door and window types in one place | Declare an [`asset`](../reference/muro/asset.md); openings reference it by name | `examples/house/assets.muro` |

### Stacking storeys

| Task | Notation | Example |
|---|---|---|
| Declare a storey | `level L1 0 h:2400 slab:150` | `examples/two-rooms.muro` |
| Declare an arithmetic run of storeys | `level L3..L9 6700 pitch:2900 h:2400 slab:500` | `examples/mansion.muro` |
| Give the top floor an upper bound | A `level R` that holds no spaces | `examples/office.muro` |
| Write the typical floor once | Begin the path `/L2..L9/` | `examples/mansion.muro` |
| Write an exception floor as a difference | Put only what differs into its own file | `examples/tower/L3.muro` |
| When the storey cannot be read from the path | `level:L1` on the space | `examples/house.muro` |
| Raise the ceiling of one room | `h:6700` on the space | `/L1/hall` in `examples/office.muro` |
| Write a basement | `level B1 -3700 … underground:1` | `examples/basement/main.muro` |
| A plant level absent from the public numbering | An independent `level M1` wedged in | `examples/twin/main.muro` |

### Connecting vertically

The level’s `slab:` specifies floor thickness. Declare a vertical boundary to connect overlapping spaces on adjacent levels.

| Task | Notation | Example |
|---|---|---|
| Connect with a stair | `boundary /L1/stair /L2/stair type:stair` | `examples/office.muro` |
| A shaft nobody walks | `type:shaft` | `examples/office.muro` |
| Remove the floor (a void) | a `type:void` boundary plus a space declaring `void:1` | `examples/office.muro` |
| Many storeys of circulation at once | [`stack`](../reference/muro/stack.md) `ev L1..L10 type:shaft` | `examples/mansion.muro` |
| Get riser counts and treads out | Write `stair:N form:return` on the space, then ask [`runs`](../reference/cli/runs.md) | `examples/basement/main.muro` |
| A ramp | `ramp:E form:return slope:6` on the space | `examples/basement/main.muro` |
| An escalator | `escalator:N` on the space; the connection is `type:stair` | `examples/complex/L1.muro` |
| A lift | `lift:1` on the space; the connection is `type:shaft` | `examples/basement/main.muro` |
| An atrium through several storeys | `stack atrium L1..L5 type:void` | `examples/complex/main.muro` |
| Express a lift passing a floor | Run the shaft through; place no lobby space | `examples/twin/core.muro` |

### Outside, site and landscape

| Task | Notation | Example |
|---|---|---|
| Create the outside | `space /out outside:1` (no region needed) | `examples/two-rooms.muro` |
| Split the outside by orientation | Separate `outside:1` spaces, `/out/n`, `/out/e`, … | `examples/house.muro` |
| A road | `space /road-s road:22000 outside:1` | `examples/complex/site.muro` |
| A site | `zone /site … site:1`, with the survey figure in `area:` | `examples/house.muro` |
| A site shape | [`polygon`](../reference/muro/origin.md#polygon) `/site x,y x,y …` | `examples/tower/site-geometry.muro` |
| Make gardens and paths real spaces | `yard` and `garden` spaces on L1 with `air:1` boundaries to the outside | `examples/house/site.muro` |
| A wall or a fence | `spec:` for the material and `air:1` on the boundary | `examples/house.muro` |
| Make a balcony semi-outdoor | Give it one `air:1` boundary with the outside | `examples/mansion.muro` |
| Get road frontage out | Let spaces under the site meet an exterior carrying `road:` | `examples/tower/site.muro` |

### Repeated layouts {#repetition}

| Task | Notation | Example |
|---|---|---|
| Many identical storeys | Begin the path `/L7..L13/` | `examples/complex/office.muro` |
| The same layout on two basement levels | `/B2..B1/` | `examples/basement/main.muro` |
| A core from the basement to the top | Nine `space` lines under `/B2..L19/` | `examples/complex/core.muro` |
| A run of guest rooms or tenancies | List widths in a `band` | `examples/complex/hotel.muro` |
| Have the widths reconciled | Use a **closed band** with no `w:rest` | `examples/tower/typical.muro` |
| Stand columns | [`column`](../reference/muro/column.md) `900 B2..L6` (no position written) | `examples/complex/main.muro` |

### Splitting into files

| Task | Notation | Example |
|---|---|---|
| Divide the work into layers | `import ./L1.muro` from the base layer | `examples/house/main.muro` |
| See how the tower entry is organised | `muro 2.1.0` / `name` / `unit` / `grid` / `level`, plus boundaries that cross storeys | `examples/tower/main.muro` |
| Isolate given geometry | Give the site shape a layer of its own | `examples/tower/site-geometry.muro` |
| See how strong each layer is | [`koyu layers`](../reference/cli/layers.md) | — |
| Override a value from a stronger layer | [`over` / `drop`](../reference/muro/over-drop.md) | Not used in the bundled examples |
| Confirm a single file and a composition agree | [`koyu diff`](../reference/cli/diff.md) | `examples/house.muro` against `examples/house/main.muro` |

### Counting and asking

| What you want to know | Command | The real thing |
|---|---|---|
| Whether the composition is broken | [`check`](../reference/cli/check.md) | Every example |
| Which rules in a profile report findings | [`validate`](../reference/cli/validate.md) | Every example |
| Areas, and the split by a carried key | [`stats`](../reference/cli/stats.md) | [office](office.md) / [twin](twin.md) |
| How many doors to get outside | [`doors`](../reference/cli/doors.md) | [two-rooms](two-rooms.md) / [mansion](mansion.md) |
| The adjacency as a whole | [`graph`](../reference/cli/graph.md) | [two-rooms](two-rooms.md) |
| The section stack-up | [`levels`](../reference/cli/levels.md) | [office](office.md) / [basement](basement.md) |
| Riser counts, treads, slopes | [`runs`](../reference/cli/runs.md) | [basement](basement.md) / [complex](complex.md) |
| Daylight | [`light`](../reference/cli/light.md) | [mansion](mansion.md) / [tower](tower.md) |
| Site, coverage, floor area ratio, frontage | [`site`](../reference/cli/site.md) | [house](house.md) / [twin](twin.md) |
| A plan drawing | [`plan`](../reference/cli/plan.md) | Every example |
| An axonometric | [`axo`](../reference/cli/axo.md) | [complex](complex.md) / [twin](twin.md) |
| The machine format | [`json`](../reference/cli/json.md) | `examples/two-rooms.canonical.json` |

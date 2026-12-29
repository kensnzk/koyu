---
title: The bundled buildings
mode: reference
---

# The bundled buildings

Choose a building [by feature](by-pattern.md) or [by size](#scale). Each example pairs source excerpts with queries and their results. Run commands from the repository root.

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

## Size does not scale with line count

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

## Where to start

- [Joined library](joined-library.md) follows a building through drawing and revision.
- [Two rooms](two-rooms.md) isolates boundaries and openings. Continue with [office](office.md) and [house](house.md).
- [Complex](complex.md) and [twin](twin.md) show repeated storeys. See the [IFC comparison](vs-ifc.md) for the smaller shared scene.

## The step-by-step example

[examples/steps/](../../examples/steps/) holds the state reached at each of six stages, from one room to two storeys. That set accompanies the tutorial rather than the gallery, so follow [the building tutorial](../start/index.md).

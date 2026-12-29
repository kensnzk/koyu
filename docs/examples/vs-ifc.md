---
title: koyu measured against IFC
mode: explanation
---

# koyu measured against IFC

The [two-room model](two-rooms.md) describes two 3.6 m × 4.5 m rooms, an internal door and an entrance. The IFC4 and IFCX files in `examples/comparison/` omit the two windows. Compare those files with the windowless input below.

## What the measurements say

| Input or output | Lines | UTF-8 bytes | Tokens (o200k_base) |
|---|---:|---:|---:|
| `examples/two-rooms.muro` as shipped | 26 | 895 | 337 |
| Same file without comments or blank lines | 16 | 499 | 224 |
| `koyu json` for the bundled file | 140 | 2,162 | 730 |
| Windowless input | 14 | 393 | 182 |
| `koyu json` for the windowless input | 116 | 1,694 | 588 |
| `two-rooms.ifc` (IFC4) | 152 | 7,291 | 3,379 |
| `two-rooms.ifcx` (IFCX alpha) | 1,030 | 20,111 | 6,034 |

To reproduce the windowless input, remove comments and blank lines, both `window` lines and the two ` daylight:1` attributes, including their leading space. Retain indentation and the final newline. Count the CLI’s JSON as printed. The IFC files describe the same rooms and doors at different levels of detail.

### Where the tokens go

The IFC4 file spends about 57% of its tokens on points, directions, placements, rectangular profiles, extrusions and shape representations. Numeric lines in the IFCX mesh data account for about 44% of its tokens. These proportions depend on the geometry and formatting in these files.

## They can answer different questions

The IFC4 example connects `IfcSpace` to walls via `IfcRelSpaceBoundary`, then to openings and doors via `IfcRelVoidsElement` and `IfcRelFillsElement`. Determining which rooms a door connects also requires interpreting the placements. The muro boundary names both spaces directly.

```sh
npx tsx src/cli.ts doors examples/two-rooms.muro /L1/a /out
```

```text
2 doors — /L1/a → /L1/b → /out
```

See [composition and exchange](../why/vs-ifc.md) for the implications of representing a connection explicitly.

## What is inside the IFC4 version

`examples/comparison/two-rooms.ifc` uses rectangular extrusions and ASCII names. It contains five walls, two spaces, two doors, two openings and eight space-boundary relations. It omits connection geometry, property sets, materials, styles, owner history and wall joins. The validation example counts selected entities and reports seven meshes. It does not check the shape of the opening cuts.

## What is inside the IFCX version

`examples/comparison/two-rooms.ifcx` uses UUID paths, `children`, `bsi::ifc::class` and embedded `usd::usdgeom::mesh` data. Doors are boxes parented to the wall without opening cuts. This is an illustration of the alpha format, with no conformance claim.

## Larger buildings and expanded JSON {#it-still-fits-an-order-of-magnitude-up}

| Building | Source bytes | Source tokens | Canonical JSON tokens |
|---|---:|---:|---:|
| [tower](tower.md) | 22,665 | 8,864 | 75,069 |
| [complex](complex.md) | 33,710 | 12,646 | 138,340 |
| [twin](twin.md) | 67,068 | 26,767 | 451,774 |

Sum the counts for each building’s `main.muro` and its imported files, encoding each file separately with `o200k_base`. Compare that total with `koyu json` on the entry. The [size table](index.md#scale) lists the corresponding floor areas and model counts. No equivalent IFC files were measured for these larger buildings.

## Reproducing it

The table measures the files shipped in `examples/comparison/`. Run the generators from the repository root to write separate copies. They derive different identifiers from the names, so their token counts differ (3,375 for IFC4 and 6,010 for IFCX). The last command counts entities and meshes in the generated IFC4 file only.

```sh
mkdir -p out
npx tsx examples/comparison/gen-ifc4.ts > out/two-rooms.ifc
npx tsx examples/comparison/gen-ifcx.ts > out/two-rooms.ifcx
npx tsx examples/comparison/validate-ifc.ts out/two-rooms.ifc
```

## Terms

Definitions of the words outside koyu — IFC, IfcSpace, IFC5 / IFCX, OpenUSD, BIM — are at the end of the [glossary](../glossary.md), along with what it means that Japanese distinguishes 建築 (architecture) from 建築物 (a building as a legal object).

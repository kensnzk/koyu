---
title: koyu axo
mode: reference
---

# koyu axo

Writes an axonometric SVG of floors, roofs, walls, columns and vertical runs. No WebGL viewer is required.

## Usage and flags {#usage}

```text
koyu axo <entry.muro> [-o <out.svg>] [--style <name>] [--language en|ja] [-d NE|NW|SE|SW] [-l <levels>] [-s <scale>] [--no-walls] [--ceilings]
```

The command writes the SVG to a file and prints its path to stdout.

| Flag | Default | Effect |
|---|---|---|
| `--style <name>` | `ink` | Sheet palette: `ink`, `blueprint` or `classic`. See [drawing styles](index.md#drawing-styles). |
| `--language` | `en` | [Drawing language](index.md#drawing-language) for generated text. |
| `-o <path>` / `--out <path>` | `out/axo.svg` | Where to write. The directory is created if missing |
| `-d <dir>` / `--dir <dir>` | `SE` | Viewing direction. `NE`, `NW`, `SE`, `SW` only |
| `-l <spec>` / `--levels <spec>` | all levels | Levels to draw. A range `L1..L5` or a list `L1,L3` |
| `-s <n>` / `--scale <n>` | `0.02` | px per mm. Positive numbers only |
| `--no-walls` | walls drawn | Drop the walls |
| `--ceilings` | ceilings not drawn | Draw ceilings too (which hides the inside) |

A range does not require digits at its endpoints. A name like `R` works as an endpoint, and every level whose `z` falls between the two endpoints is selected.

[Roof sketches](index.md#roof-sketches) · `--roof-sketches` / `--no-roof-sketches`.

## Output {#output}

For fitted storeys and profiled walls, the projection orders faces by
depth. Where faces cross, the drawing splits the projected polygons
so the nearer surface is visible on each side of the crossing. Each
piece retains the source identifier and fill of its face.

```sh
npx tsx src/cli.ts axo examples/basement/main.muro -o out/axo.svg
```

```text
Generated the axonometric: out/axo.svg
```

Stacking flags does not change the shape of the output.

```sh
npx tsx src/cli.ts axo examples/complex/main.muro -l L1..L3 -d NE -s 0.5 --ceilings -o out/axo2.svg
```

```text
Generated the axonometric: out/axo2.svg
```

## Invalid arguments {#invalid-arguments}

Unknown levels, invalid scales and unsupported viewing directions exit 2 before the file is written.

An unknown level lists the declared levels.

```sh
npx tsx src/cli.ts axo examples/complex/main.muro -l ZZ9
```

```text
Undeclared level: ZZ9 (declared: B2 B1 L1 L2 L3 L4 L5 L6 L7 L8 L9 L10 L11 L12 L13 L14 L15 L16 L17 L18 L19 R)
```

The scale must be a positive number.

```sh
npx tsx src/cli.ts axo examples/complex/main.muro -s abc
```

```text
-s takes a positive number: abc
```

The direction must be one of the four accepted values.

```sh
npx tsx src/cli.ts axo examples/complex/main.muro -d UP
```

```text
-d is one of NE / NW / SE / SW: UP
```

## Exit codes {#exit-codes}

| Exit code | Meaning |
|---|---|
| 0 | It was written |
| 1 | It could not be read because of a syntax or composition error |
| 2 | Undeclared level name / unreadable scale / unknown direction / no file path given |

**Related** · [koyu plan](plan.md) · [koyu levels](levels.md) · [koyu runs](runs.md)

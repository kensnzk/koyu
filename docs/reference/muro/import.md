---
title: import — reading a layer
mode: reference
---

# import — reading a layer

Read a layer by path, including the extension. Resolve the path relative to the importing file. Keep the relative paths of [a complete entry](../../../conformance/cases/composition-single-import/main.muro) when copying layers.

```text
import <relative path>
```

```muro-part
import ./assets.muro
import ./site.muro
import ./L1.muro
import ./L2.muro
```

## One file is one layer

The entry is the file passed to koyu. Each file it imports is a layer. In `examples/house/` the files have these roles.

| File | What it holds |
|---|---|
| `main.muro` | The entry — version, building name, unit, grid, levels, the `import` lines, and the relations that cross storeys |
| `assets.muro` | Door and window assets — the layer that corresponds to a door schedule |
| `site.muro` | The site and the exterior spaces, the wall and the gate |
| `L1.muro` | The spaces and boundaries of the ground floor |
| `L2.muro` | The spaces and boundaries of the first floor |

```text
$ koyu check examples/house/main.muro
✔ Consistent — 13 spaces / 31 boundaries
  Structural consistency only — architectural validity is what koyu validate says, separately
```

## The layer order is the tree flattened depth-first

Visit the entry at index 0. Visit each imported file before its children and finish that subtree before the next sibling.

```muro-part
# main.muro
import ./a.muro     # a imports b from inside itself
import ./c.muro     # c imports b as well
```

```text
$ koyu layers main.muro
Layers (weakest first — later layers are stronger):
  0	main.muro
  1	a.muro
  2	b.muro
  3	c.muro
```

`b.muro` is reached from `a.muro` and `c.muro`. It keeps its first index, 2. Imports and cycles never compose the same layer twice. The disk reader uses the resolved path, so symlinks or case variants resolving to the same path share one layer. A custom loader supplies the identity key. A higher index gives [greater strength](composition.md).

## What is declared exactly once

| Declaration | Location and repetition |
|---|---|
| [Version](version.md) | Entry only, at most once. Write `muro 2.1.0` for the current version. Use `koyu` through 1.1. No header selects 1.1. |
| [`mode spatial`](mode.md) | Entry only, once, from muro 1.6. |
| `name` | Any layer. Only the identical string may repeat. |
| `unit mm` | Any layer, any number of times. |
| `grid X`, `grid Y` | Once per axis, before use. |
| `level` | Any layer, before use. Each name must be unique. |
| `origin`, `azimuth` | Once each across all layers. They define one coordinate frame. |
| Space and zone paths, asset names and site shapes | Duplicate definitions fail. Use [overrides](over-drop.md) to edit existing declarations. |

An imported version line and a repeated Y grid produce these errors respectively.

```text
$ koyu check main.muro
✖ l.muro:line 1: The version is declared only in the base layer (the entry)
```

```text
$ koyu check main.muro
✖ l.muro:line 1: grid Y is declared once (in the base layer when composing)
```

## Checking a layer with dependencies {#a-layer-cannot-be-read-on-its-own}

An imported file may depend on declarations in other layers.

```text
$ koyu check examples/house/L1.muro
✖ examples/house/L1.muro:line 3: Undeclared level: level:L1
```

Pass the entry to `check`, `plan`, `stats` and `json` to include those dependencies.

## Forward references

A `boundary` may refer to spaces declared later, including spaces imported from another storey.

```muro-part
# main.muro — the spaces arrive with the imports below
boundary /home/hall1 /home/hall2 type:stair

import ./L1.muro
import ./L2.muro
```

[`over` and `drop`](over-drop.md) need an existing target when read.

## What may live in a layer

You can group spaces, boundaries, zones, assets, columns, `stack` and site declarations by storey or discipline, subject to the [location and order rules](#what-is-declared-exactly-once). For example, `examples/tower/site-geometry.muro` isolates the surveyed `polygon`.

## import does not survive

[Canonical JSON](../json/index.md) preserves the composed declarations. Equivalent single-file and layered inputs produce the same bytes.

## Errors

| Condition | Result |
|---|---|
| Missing file | `Cannot read file: ./missing.muro` |
| Duplicate space path, zone path or asset name | The message gives both source locations as `file:line`. |
| Repeated grid axis, version line or conflicting `name` | Composition stops. An identical `name` is allowed. |
| Repeated import or cycle | Each file contributes once. |

```text
$ koyu check main.muro
✖ e4.muro:line 1: Duplicate space path: /L1/a (first seen in plan.muro at line 1)
```

Give distinct spaces distinct paths. For conflicting asset names, consolidate the declarations, rename one asset or override its attributes at the point of use. [Input errors](../diagnostics/syn.md) stop composition before structural checks run.

## From the API

`parse` rejects imports because it has no loader.

```text
import is available only in file composition (parseFile / parseFiles / CLI)
```

Use [`parseFile`](../api/functions.md#node) on disk, [`parseFiles` or `parseWith`](../api/functions.md#root) for virtual files or a custom loader.

<a id="see-also"></a>

[Stacks](stack.md) · [Checks](../cli/check.md) · [Layer order](../cli/layers.md)

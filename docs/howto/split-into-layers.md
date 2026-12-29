---
title: Split a building into layers
mode: howto
---

# Split a building into layers

Split a file that passes [`check`](../reference/cli/check.md) by responsibility, for example storeys, site, joinery or measured changes. Keep the relative paths of [a complete entry](../../examples/house/main.muro) when copying layers.

## 1. Choose the base layer (the entry)

Save the following declarations as `main.muro`. Only the entry can set the version. This example keeps `name`, `unit`, grids and levels there too.

```muro-part
# main.muro
muro 1.5
name A small office
unit mm

grid X 0 6400 12800
grid Y 0 8400

level L1 0 h:2800 slab:400
level L2 4200 h:2800 slab:400
level R 8400 slab:400
```

## 2. Import layers {#imports}

Append these imports to `main.muro`. Keep the five files together.

```muro-part
import ./assets.muro
import ./L1.muro
import ./L2.muro
import ./as-built.muro
```

Save the window type in `assets.muro`.

```muro-part
# assets.muro
asset W1 window w:1400 h:1500
```

Save the entrance and lower office in `L1.muro`.

```muro-part
space /L1/office room X1..X2 Y1..Y2
space /L1/core stair X2..X3 Y1..Y2
space /out outside:1
boundary /L1/office /L1/core t:120
  door w:900 name:D1
boundary /L1/office /out
  window W1 edge:W name:W-1F
boundary /L1/core /out
  door w:1200 edge:E
```

Save the upper office and stair connection in `L2.muro`.

```muro-part
space /L2/office room X1..X2 Y1..Y2
space /L2/core stair X2..X3 Y1..Y2
boundary /L2/office /L2/core t:120
  door w:900 name:D2
boundary /L2/office /out
boundary /L2/core /out
boundary /L1/core /L2/core type:stair
```

Put the [overrides](#over) in `as-built.muro`. The output excerpts omit directory prefixes.

Resolve each import relative to the importing file. Repeated imports and cycles load each file once.

Inspect the [depth-first import order](../reference/muro/import.md#the-layer-order-is-the-tree-flattened-depth-first). Put the strongest overrides in later layers.

```text
$ npx tsx src/cli.ts layers main.muro
Layers (weakest first — later layers are stronger):
  0	main.muro
  1	assets.muro
  2	L1.muro
  3	L2.muro
  4	as-built.muro
```

The entry stays at index 0 even below its imports.

## 3. Override values {#over}

Choose an [override target](../reference/muro/over-drop.md#the-kind-of-target-is-read-from-the-shape-of-the-line) and change only the required attributes.

```muro-part
# as-built.muro — the survey laid over the plan
over /L1/office h:2600 spec:As-built
over /L1/office /L1/core t:150
```

Import the target before the edit.

```text
✖ as-built.muro:line 6: No such target for over: /L1/nowhere (place it after the layer that defines it)
```

Set each attribute once per layer.

```text
✖ as-built.muro:line 6: One layer holds two opinions about h on /L1/office (which one wins is undetermined)
```

If `over` fails, verify the spelling and import order. Define a new target only if it is missing by design. See [definitions and overrides](../reference/muro/composition.md#rule-4--definition-and-override-are-distinguished).

## 4. Edit sets with `+`, `-` or `=` {#sets}

Append the following lines to `as-built.muro`. Indent the named door, window, `seg` or `area` edit under `over`.

```muro-part
over /L1/office /out
  = window W-1F w:1800                       # replace (only the attributes written)
  + window w:900 h:1800 edge:W at:0.8 name:W-1F-b   # add
over /L2/office /L2/core
  - door D2                                  # remove
```

Give each added member a unique `name:` within its container. Compare the route before and after the `- door D2` edit.

```text
$ npx tsx src/cli.ts doors main.muro /L2/office /out
2 doors — /L2/office → /L2/core → /L1/core → /out

$ npx tsx src/cli.ts doors main.muro /L2/office /out   # after the - door D2 layer
Cannot reach /out from /L2/office
```

See [identity across renames](survive-a-rename.md).

## 5. Remove a target with `drop` {#drop}

Copy the five files into `dropped/` and append only the first line below to `dropped/as-built.muro`. The other lines illustrate different targets.

```muro-part
drop /L2/office        # a space, and its relations with it
drop /L1/a /L1/b       # a boundary
drop column C1         # a column declaration
```

An absent target is an error.

```text
✖ as-built.muro:line 6: No such target for drop: /L2/nowhere
```

Dropping a space drops the boundaries it held. [`koyu diff`](../reference/cli/diff.md) says so.

```text
$ npx tsx src/cli.ts diff main.muro dropped/main.muro
− space /L2/office (room 53.76 m2)
− boundary /L2/core | /L2/office
− boundary /L2/office | /out
```

## Check the entry and trace overrides {#check-entry}

Check the entry to include every imported layer.

```text
$ npx tsx src/cli.ts check main.muro
✔ Consistent — 5 spaces / 7 boundaries
  Structural consistency only — architectural validity is what koyu validate says, separately
```

Inspect the source of each override with `--attrs`. The API exposes the layer index in `model.attrSrc`, keyed by `<kind>:<target>:<attribute>`.

```text
$ npx tsx src/cli.ts layers main.muro --attrs
Layers (weakest first — later layers are stronger):
  0	main.muro
  1	assets.muro
  2	L1.muro
  3	L2.muro
  4	as-built.muro

Attribute provenance:
  boundary:/L1/office|/L1/core:t	← 4 as-built.muro
  space:/L1/office:h	← 4 as-built.muro
  space:/L1/office:spec	← 4 as-built.muro
```

A direct `h:2600` and the same value set by `over` produce the same canonical JSON. It omits override history.

An isolated layer fails if it refers to grids or levels defined in the entry.

```text
$ npx tsx src/cli.ts check L1.muro
✖ L1.muro:line 1: Undefined grid line name: X1
```

## When layers collide

These errors stop composition. Use the two source locations to give distinct spaces distinct paths.

```text
✖ L2.muro:line 9: Duplicate space path: /L1/office (first seen in L1.muro at line 1)
```

Declare each grid axis once and put the version in the entry only. Repeated `name` declarations must agree.

```text
✖ L2.muro:line 1: grid X is declared once (in the base layer when composing)
```

Define each asset once.

```text
✖ L2.muro:line 9: Duplicate asset name: W1 (first seen in assets.muro at line 2)
```

For a second size, rename the asset or override the placement, for example `window W1 h:1200`.

Use separate entries or branches for alternatives. Check [composition limits](../reference/muro/composition.md#what-is-not-composed) before reorganizing assets or paths.

## A worked division

Use the [house file layout](../reference/muro/import.md#one-file-is-one-layer) as a starting point. Put cross-storey relations in the entry. A `boundary` may precede the imports of `L1.muro` and `L2.muro`. To reuse surveyed geometry, isolate the `polygon` as in `examples/tower/site-geometry.muro`.

[Typical floors](add-a-storey.md#repeat) · [Site](describe-a-site.md)

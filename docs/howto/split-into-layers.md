---
title: Split a building into layers
mode: howto
---

# Split a building into layers

Keep the relative paths of [a complete entry](../../examples/house/main.muro) when copying layers.

Cut one `.muro` into layers and compose them with `import`. Divide the writing, write exceptions as differences, and let collisions fail the build.

**Composition is for time and for division of labour, not for size.** You do not split a building because it is large. You split it to share the writing, to write an exception as a difference, and to lay as-built over plan.

## Before you start

- One `.muro` file passes [`koyu check`](../reference/cli/check.md) with zero errors.
- You have some idea of the unit of division: storeys, site, joinery, as-built.

## 1. Choose the base layer (the entry)

The facts about the whole building — the version, `name`, `unit`, `grid`, `level` — are declared **exactly once** by the base layer. The file that gathers them is the entry.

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

## 2. Cut the rest into layers and import them

Spaces, boundaries, zones, assets and site outlines may live in any layer. Cut along the division of labour.

```muro-part
import ./assets.muro
import ./L1.muro
import ./L2.muro
import ./as-built.muro
```

An `import` path is **relative to the file that writes it**, not to the working directory at run time. Import the same file twice, or import in a cycle, and composition still happens once: it is idempotent.

## 3. Layers have strength — later is stronger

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

## 4. Replace values from a stronger layer — over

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

## 5. Sets compose through explicit edits — `+` / `-` / `=`

Indent the named door, window, `seg` or `area` edit under `over`.

```muro-part
over /L1/office /out
  = window W-1F w:1800                       # replace (only the attributes written)
  + window w:900 h:1800 at:0.8 name:W-1F-b   # add
over /L2/office /L2/core
  - door D2                                  # remove
```

Give each added member a unique `name:` within its container. To remove the door, use `- door D2`.

```text
$ npx tsx src/cli.ts doors main.muro /L2/office /out
2 doors — /L2/office → /L2/core → /L1/core → /out

$ npx tsx src/cli.ts doors main.muro /L2/office /out   # after the - door D2 layer
Cannot reach /out from /L2/office
```

See [identity across renames](survive-a-rename.md).

## 6. Remove things whole — drop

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
− boundary /L2/office | /out edge:W
```

## 7. Definition and override are different statements

If `over` fails, verify the spelling and import order. Define a new target only if it is missing by design. See [definitions and overrides](../reference/muro/composition.md#rule-4--definition-and-override-are-distinguished).

## Check it

`check` the entry. Imports are followed automatically and the composed building comes back. **This is the gate on the build of the whole building.**

```text
$ npx tsx src/cli.ts check main.muro
✔ Consistent — 5 spaces / 7 boundaries
  Structural consistency only — architectural validity is what koyu validate says, separately
```

Which layer supplied which value is what `--attrs` answers. The same thing is on the API as `model.attrSrc`, keyed `<kind>:<target>:<attribute>` with the layer index as the value.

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

**The machine form keeps no trace of the overriding.** A model set to `h:2600` by an `over` and a model that said `h:2600` from the start give the same canonical JSON. The canonical form answers "is this the same building", not "how was it written".

## Do not check a layer on its own

A layer file has no `grid` and no `level`, so it cannot be read alone.

```text
$ npx tsx src/cli.ts check L1.muro
✖ L1.muro:line 1: Undefined grid line name: X1
```

**Always check the entry.**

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

## What does not compose

Use separate entries or branches for alternatives. Check [composition limits](../reference/muro/composition.md#what-is-not-composed) before reorganizing assets or paths.

## A worked division

Use the [house file layout](../reference/muro/import.md#one-file-is-one-layer) as a starting point. Put cross-storey relations in the entry. A `boundary` may precede the imports of `L1.muro` and `L2.muro`. To reuse surveyed geometry, isolate the `polygon` as in `examples/tower/site-geometry.muro`.

<a id="next"></a>

[Typical floors](typical-floors.md) · [Site](describe-a-site.md)

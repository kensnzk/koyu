---
title: "Apply as-built measurements"
mode: howto
---

# Apply as-built measurements

Keep the plan in one layer. Record the measured partition, door, ceiling and new window, and remove an unbuilt store room in another. Keep the relative paths of [a complete entry](../../examples/house/main.muro) when copying layers.

## Three files

```text
main.muro       ← the entry: grid, levels, and the order the layers stack in
  plan.muro     ← layer 1: the design
  as-built.muro ← layer 2: the measurements (stronger)
```

Save the entry as `main.muro`. It is the weakest layer (index 0). Later [imports](../reference/muro/import.md) are stronger.

```muro-part
muro 1.5
name 実測を重ねた事務所
unit mm

grid X 0 3600 7200 9000
grid Y 0 4500

level L1 0 h:2700 slab:200

import ./plan.muro
import ./as-built.muro
```

Save the design as `plan.muro`.

```muro-part
space /L1/office office X1..X2 Y1..Y2 name:事務室
space /L1/hall   hall   X2..X3 Y1..Y2 name:玄関
space /L1/store  store  X3..X4 Y1..Y2 name:物置
space /out       name:外部 outside:1

boundary /L1/office /L1/hall t:120 spec:LGS
  door w:800 h:2000 name:D1

boundary /L1/hall /out t:150 spec:EW edge:S
  door w:900 h:2100 name:D2
```

## Write the as-built layer

Save the [overrides and deletions](../reference/muro/over-drop.md) in `as-built.muro`.

```muro-part
over /L1/office /L1/hall t:150 spec:LGS150-実測
over level L1 h:2660

over /L1/hall /out
  = door D2 w:850
  + window w:1200 h:900 at:0.8 name:W1

drop /L1/store
```

### Single values are replaced with `over`

The two paths select the partition. Set `t` from 120 to 150 mm and change `spec`.

```muro-part
over /L1/office /L1/hall t:150 spec:LGS150-実測
over level L1 h:2660
```

### Sets are edited explicitly

Edit each opening explicitly under `over`.

```muro-part
over /L1/hall /out
  = door D2 w:850
  + window w:1200 h:900 at:0.8 name:W1
```

- `=` updates only the supplied attributes. D2 narrows from 900 to 850 mm and keeps its 2100 mm height.
- `+` adds a named opening. Supply `name:` so later edits can identify it.
- `- door D2` removes the door.

In this muro 1.5 file, remove the opening and add it again to change `at:` or `edge:`. The [`=` edit](../reference/muro/over-drop.md) can change the position from muro 1.9 and the opening edge from muro 2.0.

```muro-part
over /L1/hall /out
  - door D2
  + door w:850 h:2100 at:0.3 name:D2
```

### What was never built is removed with `drop`

```muro-part
drop /L1/store
```

Dropping `/L1/store` removes that space and its incident boundaries. A missing target is an error. See [all `drop` targets](../reference/muro/over-drop.md#the-kind-of-target-is-read-from-the-shape-of-the-line).

## Check the measured model {#check}

```sh
koyu check main.muro
```

```text
⚠ <absolute path>/plan.muro:line 1: A default wall was derived where /L1/office faces the outside: S 3600mm / N 3600mm / W 4500mm (11700mm over 3 runs) — write a boundary to say which outside it faces
⚠ <absolute path>/plan.muro:line 2: A default wall was derived where /L1/hall faces the outside: E 4500mm / N 3600mm (8100mm over 2 runs) — write a boundary to say which outside it faces
✔ Consistent — 3 spaces / 4 boundaries (2 warnings)
  Structural consistency only — architectural validity is what koyu validate says, separately
```

The model now has three spaces, including the exterior. The two declared boundaries remain. Two implicit exterior walls produce warnings. To name their outside space, declare the exposed edges in the plan. The measured `h:2660` sets the level’s ceiling height in millimetres.

```sh
koyu levels main.muro
```

```text
L1	z:0	h:2660	slab:200
```

Use [`layers --attrs`](../reference/cli/layers.md) to trace overrides.

```sh
koyu layers main.muro --attrs
```

```text
Layers (weakest first — later layers are stronger):
  0	<dir>/main.muro
  1	<dir>/plan.muro
  2	<dir>/as-built.muro

Attribute provenance:
  boundary:/L1/office|/L1/hall:spec	← 2 <dir>/as-built.muro
  boundary:/L1/office|/L1/hall:t	← 2 <dir>/as-built.muro
  level:L1:h	← 2 <dir>/as-built.muro
```

Each `<kind>:<target>:<attribute>` key points to a layer. The three rows show the measured overrides to `spec`, `t` and `h`. Values unchanged in the plan have no row.

## Compare plan and measurements {#compare}

Save a second entry without the survey import as `plan-only.muro`.

```muro-part
muro 1.5
name 実測を重ねた事務所
unit mm

grid X 0 3600 7200 9000
grid Y 0 4500

level L1 0 h:2700 slab:200

import ./plan.muro
```

```sh
koyu diff plan-only.muro main.muro
```

```text
± level L1: h 2700 → 2660
− space /L1/store (store 8.10 m2)
− boundary /L1/hall | /L1/store
± boundary /L1/hall | /L1/office: t 120 → 150 / spec LGS → LGS150-実測
± boundary /L1/hall | /out edge:S: door D2 w 900 → 850 / + window W1 w:1200 h:900 name:W1
```

[`diff`](../reference/cli/diff.md) exits 1 for differences and 0 for identical models.

A direct `t:150` and an override to the same value produce identical [canonical JSON](../reference/json/index.md).

```text
      "kind": "wall",
      "t": 150,
      "attrs": {
        "spec": "LGS150-実測"
      },
```

## Override errors {#errors}

**Missing target**

```text
✖ <dir>/miss.muro:line 1: No such target for over: /L1/nowhere (place it after the layer that defines it)
```

Check spelling and import order. `over` requires a target that already exists.

**Two values for the same attribute in one layer**

```text
✖ <dir>/bad.muro:line 2: One layer holds two opinions about t on boundary /L1/office|/L1/hall
```

Move the override to a separate layer. This also applies if a definition already sets the attribute.

**Default wall**

Building mode derives default walls after composition. To change a wall's thickness or specification in a survey layer, declare its `boundary` in the plan first.

## Restore the plan {#restore}

Remove `import ./as-built.muro` to recover the plan. The same approach works for renovation, fit-out and services replacement.

---
title: Composition — layer strength and the six rules
mode: reference
---

# Composition — layer strength and the six rules

Composition resolves declarations from an entry and its imports into one model. Keep the relative paths of [a complete entry](../../../conformance/cases/composition-strength-order/main.muro) when copying layers.

## Rule 1 — Layers carry a declared order of strength

The [import traversal](import.md#the-layer-order-is-the-tree-flattened-depth-first) assigns each layer an index. Higher indices are stronger.

```muro-part
muro 2.1.0
grid X 0 4000 8000
level L1 0 h:2700 slab:300
import ./plan.muro        # layer 1
import ./as-built.muro    # layer 2 — this one is stronger
```

The entry remains weakest even when its `over` follows the import.

```muro-part
# main.muro — this over is scanned last, and is still the weakest opinion
import ./plan.muro
over /L1/a h:9999
```

If `plan.muro` declares `space /L1/a room X1..X2 Y1..Y2 h:2500`, its `h:2500` wins at index 1. Inspect the order with `layers`.

```text
$ koyu layers <entry.muro>
Layers (weakest first — later layers are stronger):
  0	main.muro
  1	plan.muro
  2	as-built.muro
```

## Rule 2 — For a single value, the strongest layer's opinion wins

```muro-part
over /L1/a h:2400 spec:as-built
over /L1/a /L1/b t:150 type:open
over level L1 h:2900
over asset SD1 w:900
```

Resolve each attribute separately. A stronger `h` leaves a weaker `spec` in place. In muro 2.0.0 and later a [door or window](asset.md) inherits the composed asset even if a stronger override follows placement. Explicit placement values take precedence.

A layer cannot supply the same attribute twice, even through a definition followed by `over`.

```text
$ koyu check main.muro
✖ e3.muro:line 2: One layer holds two opinions about h on /L1/a (which one wins is undetermined)
```

## Rule 3 — Sets compose through declared edits

Use [named set edits](over-drop.md) for openings, `seg` and `area`. Additions require a name unique within their container. Removals and replacements require one matching name.

```muro-part
over /L1/a /L1/b
  - door D2                              # remove
  = door D1 w:1000                       # replace (only the attributes written)
  + window w:600 h:1200 at:0.9 name:W1   # add
drop /L1/store                           # a space (its relations go with it)
drop /L1/a /L1/b                         # a boundary
drop column C1                           # a column declaration
```

To remove a column declaration, use `drop column` with an unambiguous name.

## Rule 4 — Definition and override are distinguished

A definition creates a target. A duplicate fails. [`over`](over-drop.md#the-kind-of-target-is-read-from-the-shape-of-the-line) requires a target already composed.

| Target | Allowed change |
|---|---|
| Space, zone, declared boundary, level or asset | Override supported attributes |
| Site `polygon`, `origin` or `azimuth` | Use another entry importing the same design |
| Column, beam or foundation | Remove with `drop column`, `drop beam` or `drop foundation` |
| Top-level attachment | Remove with `drop attach` in muro 2.1.0 |

```text
$ koyu check main.muro
✖ e1.muro:line 1: No such target for over: /L1/nowhere (place it after the layer that defines it)
```

```text
$ koyu check main.muro
✖ e4.muro:line 1: Duplicate space path: /L1/a (first seen in plan.muro at line 1)
```

## Rule 5 — The same input always yields the same result

The inputs include layer contents and import order. The same inputs yield the same model. [Canonical JSON](../json/index.md) stores the composed values, so overriding `h` to 2400 has the same result as writing `h:2400` directly. Imports, `stack`, spans and bands leave only their expanded declarations.

## Rule 6 — Provenance can be followed

The layer that gave the final value can be named.

```text
$ koyu layers main.muro --attrs
Layers (weakest first — later layers are stronger):
  0	main.muro
  1	plan.muro
  2	as-built.muro

Attribute provenance:
  boundary:/L1/a|/L1/b:t	← 2 as-built.muro
  space:/L1/a:h	← 2 as-built.muro
  space:/L1/a:spec	← 2 as-built.muro
```

The provenance key is `<kind>:<subject>:<attribute>`. The kind is one of `space`, `zone`, `boundary`, `level`, `asset`, and a boundary subject is spelled `<pathA>|<pathB>`. Through the API the same keys live in `model.attrSrc`, whose values are indices into `model.layers`.

---

## Collisions and errors

[Duplicate definitions](import.md#what-is-declared-exactly-once), missing edit targets, repeated attribute values in one layer and unresolved or duplicate set names stop composition. `check --json` uses [SYN01](../diagnostics/syn.md#syn01) for these conflicts and includes the source location when available. Repeated imports and cycles contribute each file once.

## What is not composed

- **Alternatives** — several schemes are not folded into one file. Branching belongs to git
- **Nested asset references** — an asset does not reference an asset
- **Per-layer namespace prefixes** — the path hierarchy is already a namespace
- **Partial loading of a layer** — a layer is composed whole

## The words of composition are 1.0 words

[VER04](../diagnostics/ver.md#ver04) rejects `over`, `drop` and `+`, `-` or `=` edits before 1.0. An omitted [version](version.md) selects 1.1.

```text
VER04  A koyu 0.5 file uses a 1.0 word: over /L1/a h:2500 (a composition override) — raise the version to koyu 1.0
VER04  A koyu 0.5 file uses a 1.0 word: drop /L1/b (a composition removal) — raise the version to koyu 1.0
```

[Imports](import.md) · [Stacks](stack.md) · [Checks](../cli/check.md)
